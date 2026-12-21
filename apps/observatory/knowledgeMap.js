// @target: /apps/observatory/knowledgeMap.js [new file] | @lang: javascript | @theory: Graph Drawing & Visual Analytics
// @intent: 100% local, zero-CDN 4-lens interactive Knowledge Map (Force Constellation, Yggdrasil Sunburst, SIG Atlas, Relation Chord) for Hlidskjalf Observatory.

(() => {
  'use strict';

  const CATEGORY_PALETTE = [
    '#14b8a6', // teal
    '#22d3ee', // cyan
    '#f5b841', // gold
    '#34d399', // emerald
    '#a78bfa', // violet
    '#fb7185', // rose
    '#38bdf8', // sky
    '#fbbf24', // amber
    '#4ade80', // green
    '#c084fc', // purple
    '#f97316', // orange
    '#2dd4bf', // turquoise
    '#f472b6', // pink
  ];

  const KIND_COLORS = {
    card: '#f5b841',
    synset: '#14b8a6',
    hybrid: '#22d3ee',
    frontier: '#fb923c',
    thesis_preview: '#34d399',
  };

  const ROLE_COLORS = {
    axiom_concept: '#14b8a6',
    empirical_claim: '#38bdf8',
    epistemic_question: '#fb923c',
    causal_mechanism: '#f5b841',
    dialectical_tension: '#f43f5e',
    action_plan: '#a78bfa',
    emergent_thesis: '#34d399',
  };

  const AXIS_COLORS = {
    taxonomic: '#14b8a6',
    compositional: '#22d3ee',
    causal: '#f5b841',
    spatial: '#a78bfa',
    scope: '#fb923c',
    associative: '#94a3b8',
  };

  const BOUNDARY_COLORS = {
    open: '#10b981',
    sealed: '#ef4444',
    isolated: '#f43f5e',
    breached: '#f97316',
    abstract: '#38bdf8',
  };

  function hashString(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function escapeHtml(raw) {
    return String(raw ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function categoryColor(cat) {
    const clean = String(cat || 'General Purpose');
    return CATEGORY_PALETTE[hashString(clean) % CATEGORY_PALETTE.length];
  }

  const km = {
    lens: 'constellation',
    scope: 'unified',
    colorBy: 'category',
    sigFilter: 'ALL',
    search: '',
    swarmMode: true,
    hideOrphans: false,
    includeWhispers: true,
    includeMeronyms: true,
    includeSynonyms: false,
    showLabels: true,
    animateFlow: true,
    showAstrolabeGrid: false,
    enabledAxes: new Set(['taxonomic', 'compositional', 'causal', 'spatial', 'scope', 'associative']),
    physicsRunning: true,
    egoOnly: false,
    data: null,
    nodesById: new Map(),
    swarmClusters: [],
    swarmClusterById: new Map(),
    swarmBridges: [],
    sectors: [],
    sectorById: new Map(),
    expandedSwarmIds: new Set(),
    expandingSwarmIds: new Set(),
    hoveredSwarmId: null,
    adjMap: new Map(),
    edgeKeys: new Set(),
    simNodes: [],
    simNodeById: new Map(),
    filteredNodes: [],
    filteredNodeSet: new Set(),
    filteredEdges: [],
    maxVisibleNodes: 3000,
    collapseThreshold: 120,
    recencySeq: 0,
    liveIngest: {
      active: false,
      jobId: null,
      label: '',
      batchesReceived: 0,
      cardsAdded: 0,
      linksAdded: 0,
      liveNodeIds: new Set(),
      liveEdgeKeys: new Set(),
      hideTimer: null,
      lastHudSyncMs: 0,
    },
    selectedNodeId: null,
    hoveredNodeId: null,
    selectedSig: null,
    selectedRibbon: null,
    pathStartId: null,
    pathEndId: null,
    pathNodeIds: new Set(),
    pathEdgeKeys: new Set(),
    pathOrdered: [],
    sunburstTrail: [],
    camera: { x: 0, y: 0, zoom: 1 },
    cameraTarget: null,
    thinkingFx: [],
    autoExpandCooldownMs: 0,
    minimapRect: null,
    alpha: 1,
    draggingNode: null,
    panning: false,
    pointerDownPos: null,
    lastPointerPos: { x: 0, y: 0 },
    pointerMoved: false,
    rafId: 0,
    lastFrameMs: 0,
    packetPhase: 0,
    initialized: false,
    needsFit: true,
    fetchSeq: 0,
  };

  function getObs() {
    if (window.OdinObservatory?.getObserverParams) {
      return window.OdinObservatory.getObserverParams();
    }
    const sel = document.getElementById('observer-select');
    const [observer = 'creator:odin', role = 'creator'] = String(sel?.value || 'creator:odin|creator').split('|');
    return { observer, role };
  }

  function notifyToast(title, kind, detail) {
    if (window.OdinObservatory?.showToast) {
      window.OdinObservatory.showToast(title, kind, detail);
    }
  }

  function colorForNode(node) {
    if (km.colorBy === 'role') {
      return ROLE_COLORS[node.epistemicRole] || '#38bdf8';
    }
    if (km.colorBy === 'kind') {
      return KIND_COLORS[node.kind] || '#94a3b8';
    }
    if (km.colorBy === 'boundary') {
      return BOUNDARY_COLORS[node.boundaryState] || '#38bdf8';
    }
    if (km.colorBy === 'completeness') {
      const pct = Number(node.completenessPct ?? 0);
      if (pct >= 80) return '#10b981';
      if (pct >= 40) return '#f5b841';
      return '#fb7185';
    }
    return categoryColor(node.category || node.sig);
  }

  function colorForCompleteness(pct) {
    if (pct >= 80) return '#10b981';
    if (pct >= 40) return '#f5b841';
    return '#fb7185';
  }

  async function fetchKnowledgeMap({ preservePositions = true, force = false } = {}) {
    if (!force && km.liveIngest.active && km.data && (km.data.nodes?.length ?? 0) > 0) {
      return;
    }
    const seq = ++km.fetchSeq;
    const { observer, role } = getObs();
    const qs = new URLSearchParams({
      observer,
      role,
      scope: km.scope,
      includeWhispers: String(km.includeWhispers),
      includeMeronyms: String(km.includeMeronyms),
      includeSynonyms: String(km.includeSynonyms),
      maxNodes: String(km.maxVisibleNodes),
    });
    const res = await fetch(`/api/knowledge-map?${qs.toString()}`);
    if (!res.ok) return;
    const payload = await res.json();
    if (seq !== km.fetchSeq) return;

    const prevPos = new Map();
    if (preservePositions) {
      for (const sn of km.simNodes) {
        prevPos.set(sn.id, { x: sn.x, y: sn.y, vx: sn.vx, vy: sn.vy });
      }
    }

    km.data = payload;
    km.nodesById = new Map((payload.nodes ?? []).map((n) => [n.id, n]));
    km.edgeKeys = new Set(
      (payload.edges ?? []).map((e) => `${e.source}::${e.target}::${e.relation || 'relates_to'}::${e.kind || 'vault_link'}`),
    );
    km.swarmClusters = payload.swarmClusters ?? [];
    km.swarmClusterById = new Map(km.swarmClusters.map((c) => [c.id, c]));
    km.swarmBridges = payload.swarmBridges ?? [];
    km.expandingSwarmIds.clear();
    populateSigFilterOptions(payload.sigAtlas ?? []);
    populateSourceBoxJumpOptions(payload.sourceBoxes ?? []);
    rebuildSimulationNodes(prevPos);
    applyFiltersAndPaths();
    updateHudKpis();
    renderInspector();
    renderActiveLens();
  }

  function populateSigFilterOptions(sigAtlas) {
    const sel = document.getElementById('kmap-sig-filter');
    if (!sel) return;
    const prev = km.sigFilter || 'ALL';
    const opts = [
      `<option value="ALL">All Active SIGs (${sigAtlas.length})</option>`,
      ...sigAtlas.map(
        (b) => `<option value="${escapeHtml(b.sig)}">${escapeHtml(b.sig)} — ${escapeHtml(b.label)} (${b.totalCount})</option>`,
      ),
    ];
    sel.innerHTML = opts.join('');
    if (Array.from(sel.options).some((o) => o.value === prev)) {
      sel.value = prev;
    } else {
      sel.value = 'ALL';
      km.sigFilter = 'ALL';
    }
  }

  function populateSourceBoxJumpOptions(sourceBoxes) {
    const sel = document.getElementById('kmap-source-box-jump');
    if (!sel) return;
    const prev = sel.value || '';
    const list = Array.isArray(sourceBoxes) ? sourceBoxes : [];
    const opts = [
      `<option value="">All Containers (${list.length} box${list.length === 1 ? '' : 'es'})</option>`,
      ...list.map(
        (b) => `<option value="${escapeHtml(b.swarmId || `swarm:box:${b.nuid}`)}">${escapeHtml(b.title)} (${b.memberCount ?? 0} cards)</option>`,
      ),
    ];
    sel.innerHTML = opts.join('');
    if (prev && Array.from(sel.options).some((o) => o.value === prev)) {
      sel.value = prev;
    } else {
      sel.value = '';
    }
  }

  function normalizeAngle(rad) {
    let a = rad;
    while (a <= -Math.PI) a += Math.PI * 2;
    while (a > Math.PI) a -= Math.PI * 2;
    return a;
  }

  function pushThinkingFx(kind, opts = {}) {
    const now = performance.now();
    km.thinkingFx.push({
      kind: String(kind || 'ingest'),
      createdMs: now,
      durationMs: Number(opts.durationMs) || 1050,
      targetX: Number.isFinite(opts.targetX) ? opts.targetX : 0,
      targetY: Number.isFinite(opts.targetY) ? opts.targetY : 0,
      ctrlX: Number.isFinite(opts.ctrlX) ? opts.ctrlX : 0,
      ctrlY: Number.isFinite(opts.ctrlY) ? opts.ctrlY : 0,
      fromX: Number.isFinite(opts.fromX) ? opts.fromX : 0,
      fromY: Number.isFinite(opts.fromY) ? opts.fromY : 0,
      maxRadius: Number.isFinite(opts.maxRadius) ? opts.maxRadius : 950,
      color: opts.color || '#22d3ee',
      label: opts.label || '',
    });
    if (km.thinkingFx.length > 24) {
      km.thinkingFx.splice(0, km.thinkingFx.length - 24);
    }
    startAnimationLoop();
  }

  function assignYggdrasilSectors(nodesList, { snapUnplaced = false } = {}) {
    const list = Array.isArray(nodesList) ? nodesList : [];
    const groups = new Map();
    let rootNode = null;

    for (const n of list) {
      if (n.id === 'ODIN-RUNE-ROOT-FE-SYD') {
        rootNode = n;
        continue;
      }
      const swId = n.swarmId || `swarm:cat:${n.category || n.sig || 'General'}`;
      let g = groups.get(swId);
      if (!g) {
        const cl = km.swarmClusterById.get(swId);
        g = {
          id: swId,
          label: cl?.label || n.swarmLabel || n.category || n.sig || 'General',
          kind: cl?.kind || (swId.startsWith('swarm:box:') ? 'source_box' : 'domain'),
          dominantSig: cl?.dominantSig || n.sig,
          dominantCategory: cl?.dominantCategory || n.category || n.sig,
          memberCount: cl?.memberCount || 0,
          nodes: [],
        };
        groups.set(swId, g);
      }
      g.nodes.push(n);
    }

    const orderedGroups = Array.from(groups.values()).sort((a, b) => {
      const aBox = a.kind === 'source_box' ? 0 : 1;
      const bBox = b.kind === 'source_box' ? 0 : 1;
      if (aBox !== bBox) return aBox - bBox;
      return b.nodes.length - a.nodes.length || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0);
    });

    const totalWeight = orderedGroups.reduce((acc, g) => acc + Math.max(4, Math.sqrt(Math.max(1, g.memberCount || g.nodes.length)) * 3), 0);
    const totalPad = orderedGroups.length > 1 ? Math.min(Math.PI * 0.34, orderedGroups.length * 0.085) : 0;
    const availAngle = Math.max(0.5, Math.PI * 2 - totalPad);
    const perGap = orderedGroups.length > 1 ? totalPad / orderedGroups.length : 0;

    km.sectors = [];
    km.sectorById.clear();

    if (rootNode) {
      rootNode.zDepth = 0;
      rootNode.sectorId = 'core';
      rootNode.targetX = 0;
      rootNode.targetY = 0;
      rootNode.rMin = 0;
      rootNode.rMax = 40;
      if (snapUnplaced || !Number.isFinite(rootNode.x)) {
        rootNode.x = 0;
        rootNode.y = 0;
      }
    }

    const goldenAngle = 2.399963229728653;
    for (let gIdx = 0; gIdx < orderedGroups.length; gIdx += 1) {
      const g = orderedGroups[gIdx];
      const limbSize = Math.max(g.memberCount || 0, g.nodes.length);
      const thetaMid = -Math.PI + gIdx * goldenAngle;
      const hubR = orderedGroups.length === 1 ? 0 : 340 + Math.sqrt(gIdx + 1) * 260 + Math.sqrt(limbSize) * 18;
      const outerR = Math.max(580, hubR + 220 + Math.sqrt(limbSize) * 48);
      const span = orderedGroups.length === 1 ? Math.PI * 2 : (Math.PI * 2) / Math.max(3, orderedGroups.length);
      const hubX = Math.cos(thetaMid) * hubR;
      const hubY = Math.sin(thetaMid) * hubR;
      const ctrlX = hubX * 0.52;
      const ctrlY = hubY * 0.52;
      const color = g.kind === 'source_box' ? '#f59e0b' : categoryColor(g.dominantCategory || g.dominantSig);

      const sector = {
        id: g.id,
        label: g.label,
        kind: g.kind,
        color,
        thetaMin: thetaMid - span * 0.5,
        thetaMax: thetaMid + span * 0.5,
        thetaMid,
        span,
        hubR,
        outerR,
        hubX,
        hubY,
        ctrlX,
        ctrlY,
        memberCount: limbSize,
      };
      km.sectors.push(sector);
      km.sectorById.set(g.id, sector);

      const sortedMembers = g.nodes.slice().sort(
        (a, b) =>
          (b.swarmRole === 'hub' ? 1000 : b.swarmRole === 'anchor' ? 600 : 0) -
            (a.swarmRole === 'hub' ? 1000 : a.swarmRole === 'anchor' ? 600 : 0) ||
          (b.degree || 0) - (a.degree || 0) ||
          (a.id < b.id ? -1 : 1),
      );

      for (let mIdx = 0; mIdx < sortedMembers.length; mIdx += 1) {
        const n = sortedMembers[mIdx];
        const localR = mIdx === 0 && n.swarmRole === 'hub' ? 0 : 48 + Math.sqrt(mIdx + 1) * 46;
        const localTheta = mIdx * goldenAngle + (hashString(n.id) % 31) * 0.02;
        const tx = hubX + Math.cos(localTheta) * localR;
        const ty = hubY + Math.sin(localTheta) * localR;

        n.sectorId = g.id;
        n.thetaMin = null;
        n.thetaMax = null;
        n.rMin = 110;
        n.rMax = null;
        n.targetX = tx;
        n.targetY = ty;
        if (snapUnplaced || !Number.isFinite(n.x) || !Number.isFinite(n.y)) {
          n.x = tx;
          n.y = ty;
        }
      }
    }
  }

  function rebuildSimulationNodes(prevPos = new Map()) {
    const rawNodes = km.data?.nodes ?? [];
    const nextSimNodes = [];
    const nextMap = new Map();

    for (const n of rawNodes) {
      const old = prevPos.get(n.id);
      const simNode = {
        ...n,
        x: old?.x,
        y: old?.y,
        vx: old?.vx ?? 0,
        vy: old?.vy ?? 0,
        _recencySeq: n._recencySeq || n.createdOrder || nextSimNodes.length + 1,
        radius:
          n.id === 'ODIN-RUNE-ROOT-FE-SYD'
            ? 19
            : n.swarmRole === 'hub'
              ? Math.max(9.5, Math.min(16, 9 + Math.sqrt(n.degree || 0) * 1.25))
              : n.kind === 'frontier'
                ? 7.5
                : Math.max(5.5, Math.min(14.5, 5.5 + Math.sqrt(n.degree || 0) * 1.4)),
      };
      if (simNode._recencySeq > km.recencySeq) km.recencySeq = simNode._recencySeq;
      nextSimNodes.push(simNode);
      nextMap.set(n.id, simNode);
    }

    assignYggdrasilSectors(nextSimNodes, { snapUnplaced: false });
    km.simNodes = nextSimNodes;
    km.simNodeById = nextMap;
    km.alpha = prevPos.size > 0 ? 0.28 : 0.72;
    if (prevPos.size === 0) km.needsFit = true;
  }

  function recomputeShortestPath() {
    km.pathNodeIds = new Set();
    km.pathEdgeKeys = new Set();
    km.pathOrdered = [];
    const startEl = document.getElementById('kmap-path-start');
    const endEl = document.getElementById('kmap-path-end');
    const resEl = document.getElementById('kmap-path-result');

    const startNode = km.pathStartId ? km.nodesById.get(km.pathStartId) : null;
    const endNode = km.pathEndId ? km.nodesById.get(km.pathEndId) : null;
    if (startEl) startEl.textContent = startNode ? startNode.label : '—';
    if (endEl) endEl.textContent = endNode ? endNode.label : '—';

    if (!startNode || !endNode) {
      if (resEl) resEl.textContent = 'Select two nodes to compute Huginn path.';
      return;
    }
    if (startNode.id === endNode.id) {
      km.pathNodeIds.add(startNode.id);
      km.pathOrdered = [startNode.id];
      if (resEl) resEl.textContent = `0 hops (${startNode.label})`;
      return;
    }

    const adj = new Map();
    for (const edge of km.filteredEdges) {
      let sList = adj.get(edge.source);
      if (!sList) {
        sList = [];
        adj.set(edge.source, sList);
      }
      sList.push({ nxt: edge.target, edge });
      let tList = adj.get(edge.target);
      if (!tList) {
        tList = [];
        adj.set(edge.target, tList);
      }
      tList.push({ nxt: edge.source, edge });
    }

    const queue = [startNode.id];
    const parent = new Map([[startNode.id, null]]);
    let head = 0;
    let found = false;
    while (head < queue.length && !found) {
      const cur = queue[head++];
      for (const { nxt, edge } of adj.get(cur) ?? []) {
        if (!nxt || parent.has(nxt)) continue;
        parent.set(nxt, { prev: cur, relation: edge.relation, edge });
        if (nxt === endNode.id) {
          found = true;
          break;
        }
        queue.push(nxt);
      }
    }

    if (!found) {
      if (resEl) resEl.textContent = 'No connected path under active filters.';
      return;
    }

    const steps = [];
    let cur = endNode.id;
    while (cur) {
      km.pathNodeIds.add(cur);
      steps.unshift(cur);
      const pInfo = parent.get(cur);
      if (!pInfo) break;
      km.pathEdgeKeys.add(`${pInfo.edge.source}::${pInfo.edge.target}`);
      km.pathEdgeKeys.add(`${pInfo.edge.target}::${pInfo.edge.source}`);
      cur = pInfo.prev;
    }
    km.pathOrdered = steps;
    if (resEl) {
      const names = steps.map((id) => km.nodesById.get(id)?.label ?? id);
      resEl.textContent = `${steps.length - 1} hop(s): ${names.join(' → ')}`;
    }
  }

  function applyFiltersAndPaths() {
    const q = km.search.trim().toLowerCase();
    const rawEdges = km.data?.edges ?? [];
    const baseMatch = new Set();

    for (const n of km.simNodes) {
      if (km.sigFilter !== 'ALL' && n.sig !== km.sigFilter) continue;
      if (
        km.hideOrphans &&
        (n.degree || 0) === 0 &&
        n.id !== km.selectedNodeId &&
        n.id !== 'ODIN-RUNE-ROOT-FE-SYD' &&
        n.kind !== 'frontier' &&
        n.kind !== 'thesis_preview'
      ) {
        continue;
      }
      if (q) {
        const hay = `${n.label} ${n.id} ${n.synsetId || ''} ${n.sig} ${n.category} ${n.swarmLabel || ''} ${(n.tags ?? []).join(' ')} ${n.summary}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      baseMatch.add(n.id);
    }

    // Build filtered edge set connecting kept nodes & allowed axes
    let visibleSet = new Set(baseMatch);
    if (km.egoOnly && km.selectedNodeId && km.simNodeById.has(km.selectedNodeId)) {
      const hop1 = new Set([km.selectedNodeId]);
      const hop2 = new Set([km.selectedNodeId]);
      for (const e of rawEdges) {
        if (!km.enabledAxes.has(e.axis)) continue;
        if (e.source === km.selectedNodeId) hop1.add(e.target);
        if (e.target === km.selectedNodeId) hop1.add(e.source);
      }
      for (const e of rawEdges) {
        if (!km.enabledAxes.has(e.axis)) continue;
        if (hop1.has(e.source)) hop2.add(e.target);
        if (hop1.has(e.target)) hop2.add(e.source);
      }
      visibleSet = new Set([...hop2].filter((id) => baseMatch.has(id) || id === km.selectedNodeId));
    }

    km.filteredNodeSet = visibleSet;
    km.filteredNodes = km.simNodes.filter((n) => visibleSet.has(n.id));
    km.filteredEdges = rawEdges.filter(
      (e) => km.enabledAxes.has(e.axis) && visibleSet.has(e.source) && visibleSet.has(e.target),
    );

    const adj = new Map();
    for (const n of km.filteredNodes) adj.set(n.id, []);
    for (const e of km.filteredEdges) {
      adj.get(e.source)?.push({ edge: e, neighborId: e.target, dir: 'out' });
      adj.get(e.target)?.push({ edge: e, neighborId: e.source, dir: 'in' });
    }
    km.adjMap = adj;

    const metaEl = document.getElementById('kmap-search-meta');
    if (metaEl) {
      metaEl.textContent = q || km.sigFilter !== 'ALL' || km.egoOnly || km.hideOrphans
        ? `Showing ${km.filteredNodes.length} of ${km.simNodes.length} nodes (${km.filteredEdges.length} edges)`
        : '';
    }

    recomputeShortestPath();
  }

  function updateHudKpis() {
    const sum = km.data?.summary ?? {};
    const nEl = document.getElementById('kmap-kpi-nodes');
    const eEl = document.getElementById('kmap-kpi-edges');
    const sEl = document.getElementById('kmap-kpi-sigs');
    const fEl = document.getElementById('kmap-kpi-frontier');
    const scEl = document.getElementById('kmap-kpi-sealed');
    const totalVault = sum.totalVaultNodes ?? km.filteredNodes.length;
    const nodeCountLabel = sum.capped && totalVault > km.filteredNodes.length
      ? `${km.filteredNodes.length}/${totalVault}`
      : `${km.filteredNodes.length}`;
    if (nEl) nEl.textContent = `Nodes: ${nodeCountLabel} (C:${sum.cardCount ?? 0} H:${sum.hybridCount ?? 0} S:${sum.synsetCount ?? 0})`;
    if (eEl) eEl.textContent = `Edges: ${km.filteredEdges.length}`;
    if (sEl) sEl.textContent = `SIGs: ${sum.activeSigCount ?? 0}`;
    if (fEl) fEl.textContent = `Frontier: ${(sum.frontierCount ?? 0) + (sum.whisperNodesCount ?? 0)}`;
    if (scEl) scEl.textContent = `Sealed: ${sum.sealedCount ?? 0}`;

    const capEl = document.getElementById('kmap-live-cap-note');
    if (capEl) {
      if (isMacroHullMode()) {
        capEl.textContent = `Clustered (${km.swarmClusters.length} groups, cap ${km.maxVisibleNodes}) • click hull to expand`;
      } else if (sum.capped && totalVault > km.filteredNodes.length) {
        capEl.textContent = `Showing top ${km.filteredNodes.length} of ${totalVault} newest/most-connected`;
      } else {
        capEl.textContent = '';
      }
    }

    renderLegend();
    renderBreadcrumbs();
  }

  function renderLegend() {
    const legEl = document.getElementById('kmap-legend');
    if (!legEl) return;
    if (km.lens === 'chord') {
      legEl.innerHTML = Object.entries(AXIS_COLORS)
        .map(([ax, col]) => `<span><span class="dot" style="background:${col}"></span>${escapeHtml(ax)}</span>`)
        .join('');
      return;
    }
    if (km.colorBy === 'kind') {
      legEl.innerHTML = [
        ['Vault Card', KIND_COLORS.card],
        ['Hybrid (Card+Syn)', KIND_COLORS.hybrid],
        ['Yggdrasil Synset', KIND_COLORS.synset],
        ['Whisper Frontier', KIND_COLORS.frontier],
      ]
        .map(([lbl, col]) => `<span><span class="dot" style="background:${col}"></span>${lbl}</span>`)
        .join('');
      return;
    }
    if (km.colorBy === 'boundary') {
      legEl.innerHTML = [
        ['Open', BOUNDARY_COLORS.open],
        ['Abstract (Lexicon)', BOUNDARY_COLORS.abstract],
        ['Sealed (Heimdall)', BOUNDARY_COLORS.sealed],
      ]
        .map(([lbl, col]) => `<span><span class="dot" style="background:${col}"></span>${lbl}</span>`)
        .join('');
      return;
    }
    if (km.colorBy === 'completeness') {
      legEl.innerHTML = [
        ['High (>=80%)', '#10b981'],
        ['Partial (40-79%)', '#f5b841'],
        ['Sparse / Stub (<40%)', '#fb7185'],
      ]
        .map(([lbl, col]) => `<span><span class="dot" style="background:${col}"></span>${lbl}</span>`)
        .join('');
      return;
    }
    const topCats = Array.from(new Set((km.data?.sigAtlas ?? []).slice(0, 5).map((b) => b.category)));
    legEl.innerHTML = topCats
      .map((cat) => `<span><span class="dot" style="background:${categoryColor(cat)}"></span>${escapeHtml(cat)}</span>`)
      .join('');
  }

  function renderBreadcrumbs() {
    const bcEl = document.getElementById('kmap-breadcrumbs');
    if (!bcEl) return;
    const parts = [];
    if (km.lens !== 'constellation') {
      parts.push(`<button type="button" class="sm teal" data-km-nav="main">← Main Map</button>`);
    }
    const isNarrowed = km.sigFilter !== 'ALL' || Boolean(km.search.trim()) || km.egoOnly || km.enabledAxes.size < 6;
    if (isNarrowed) {
      parts.push(`<button type="button" class="sm gold" data-km-nav="reset">Reset Filters (Full Map)</button>`);
    }
    if (km.expandedSwarmIds.size > 0) {
      parts.push(`<button type="button" class="sm cyan" data-km-nav="collapse-hulls">Collapse Hulls (${km.expandedSwarmIds.size})</button>`);
    }
    if (km.lens === 'sunburst' && km.data?.taxonomyTree) {
      const items =
        findSubtreePath(
          km.data.taxonomyTree,
          km.sunburstTrail[km.sunburstTrail.length - 1] || km.data.taxonomyTree.id,
        ) ?? [km.data.taxonomyTree];
      parts.push(
        items
          .map(
            (node, idx) =>
              `${idx > 0 ? '<span class="muted">›</span>' : ''}<button type="button" class="sm ${idx === items.length - 1 ? 'gold' : ''}" data-km-crumb="${escapeHtml(node.id)}">${escapeHtml(node.label)}</button>`,
          )
          .join(''),
      );
    }
    bcEl.innerHTML = parts.join('');
    bcEl.querySelector('[data-km-nav="main"]')?.addEventListener('click', () => {
      setLens('constellation');
    });
    bcEl.querySelector('[data-km-nav="reset"]')?.addEventListener('click', () => {
      resetToOverview({ clearFilters: true, switchToConstellation: false, refit: true });
    });
    bcEl.querySelector('[data-km-nav="collapse-hulls"]')?.addEventListener('click', () => {
      km.expandedSwarmIds.clear();
      renderBreadcrumbs();
      renderConstellationNow();
    });
    bcEl.querySelectorAll('[data-km-crumb]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-km-crumb');
        if (id === km.data.taxonomyTree.id) km.sunburstTrail = [];
        else km.sunburstTrail = [id];
        renderBreadcrumbs();
        renderSunburst();
      });
    });
  }

  // ── LENS 1: Physics Force-Directed Constellation (Canvas 2D) ──────────────────

  function fitToScreen() {
    const canvas = document.getElementById('kmap-canvas');
    if (!canvas || km.filteredNodes.length === 0) {
      km.camera = { x: 0, y: 0, zoom: 1 };
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, rect.width || 800);
    const h = Math.max(240, rect.height || 540);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of km.filteredNodes) {
      if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) continue;
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
    if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
      km.camera = { x: 0, y: 0, zoom: 1 };
      return;
    }
    const spanX = Math.max(120, maxX - minX + 90);
    const spanY = Math.max(120, maxY - minY + 90);
    const zoom = Math.max(0.06, Math.min(1.65, Math.min(w / spanX, h / spanY) * 0.88));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    km.camera.x = Number.isFinite(cx) ? cx : 0;
    km.camera.y = Number.isFinite(cy) ? cy : 0;
    km.camera.zoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
    km.needsFit = false;
  }

  function centerOnNode(node) {
    if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) return;
    km.camera.x = node.x;
    km.camera.y = node.y;
    if (!Number.isFinite(km.camera.zoom) || km.camera.zoom < 1.05) km.camera.zoom = 1.25;
  }

  function clampNodeToSectorForce(n, alpha) {
    if (!Number.isFinite(n.targetX) || !Number.isFinite(n.targetY)) return;
    // Gentle cluster neighborhood tether without trapping nodes in narrow wedges
    n.vx += (n.targetX - n.x) * 0.008 * alpha;
    n.vy += (n.targetY - n.y) * 0.008 * alpha;

    // Keep Odin Core (0, 0) clear
    const r = Math.hypot(n.x, n.y) || 1;
    if (r < 110) {
      const push = (110 - r) * 0.16 * alpha;
      n.vx += (n.x / r) * push;
      n.vy += (n.y / r) * push;
    }
  }

  function stepPhysics() {
    const nodes = km.filteredNodes;
    const count = nodes.length;
    if (count === 0 || !km.physicsRunning || km.alpha < 0.008) return;

    const alpha = km.alpha;

    if (count > 250) {
      // O(N) Spatial-Grid Separation + Local Pairwise De-Stacking + Sector-Bounded Springs
      const cellSize = 56;
      const grid = new Map();

      for (let i = 0; i < count; i += 1) {
        const n = nodes[i];
        const gx = Math.floor(n.x / cellSize);
        const gy = Math.floor(n.y / cellSize);
        const key = `${gx},${gy}`;
        let cell = grid.get(key);
        if (!cell) {
          cell = { count: 0, sumX: 0, sumY: 0, sumVx: 0, sumVy: 0, sample: [] };
          grid.set(key, cell);
        }
        cell.count += 1;
        cell.sumX += n.x;
        cell.sumY += n.y;
        cell.sumVx += n.vx;
        cell.sumVy += n.vy;
        if (cell.sample.length < 8) cell.sample.push(n);
      }

      for (let i = 0; i < count; i += 1) {
        const n = nodes[i];
        if (n === km.draggingNode || n.id === 'ODIN-RUNE-ROOT-FE-SYD') continue;

        clampNodeToSectorForce(n, alpha);

        // Local cell separation + bounded pairwise de-stacking so nodes never pile up
        const gx = Math.floor(n.x / cellSize);
        const gy = Math.floor(n.y / cellSize);
        const cell = grid.get(`${gx},${gy}`);
        if (cell && cell.count > 1) {
          const avgVx = cell.sumVx / cell.count;
          const avgVy = cell.sumVy / cell.count;
          n.vx += (avgVx - n.vx) * 0.03;
          n.vy += (avgVy - n.vy) * 0.03;

          const meanX = cell.sumX / cell.count;
          const meanY = cell.sumY / cell.count;
          let sx = n.x - meanX;
          let sy = n.y - meanY;
          let d2 = sx * sx + sy * sy;
          if (d2 < 4) {
            sx = ((hashString(n.id) % 11) - 5) || 1.7;
            sy = (((hashString(n.id) >> 4) % 11) - 5) || -1.7;
            d2 = sx * sx + sy * sy;
          }
          const sDist = Math.sqrt(d2) || 1;
          const press = Math.min(4.8, cell.count * 0.42) * alpha * 6.5;
          n.vx += (sx / sDist) * press;
          n.vy += (sy / sDist) * press;

          for (let j = 0; j < cell.sample.length; j += 1) {
            const b = cell.sample[j];
            if (b === n) continue;
            let pdx = n.x - b.x;
            let pdy = n.y - b.y;
            let pd2 = pdx * pdx + pdy * pdy;
            const minSep = (n.radius || 7) + (b.radius || 7) + 14;
            if (pd2 < minSep * minSep) {
              if (pd2 < 1) {
                pdx = ((hashString(n.id) % 9) - 4) || 1.3;
                pdy = ((hashString(b.id) % 9) - 4) || -1.3;
                pd2 = pdx * pdx + pdy * pdy;
              }
              const pd = Math.sqrt(pd2) || 1;
              const push = ((minSep - pd) / minSep) * 3.8 * alpha;
              n.vx += (pdx / pd) * push;
              n.vy += (pdy / pd) * push;
            }
          }
        }
      }

      for (let i = 0; i < km.filteredEdges.length; i += 1) {
        const e = km.filteredEdges[i];
        const s = km.simNodeById.get(e.source);
        const t = km.simNodeById.get(e.target);
        if (!s || !t) continue;
        // Skip cross-sector spring pulls at macro scale so sectors never drag into a central blob
        if (s.sectorId && t.sectorId && s.sectorId !== t.sectorId && s.id !== 'ODIN-RUNE-ROOT-FE-SYD' && t.id !== 'ODIN-RUNE-ROOT-FE-SYD') {
          continue;
        }
        const dx = t.x - s.x;
        const dy = t.y - s.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const restLen = e.kind === 'vault_link' ? 88 : 74;
        const stretch = (dist - restLen) * 0.035 * alpha;
        const fx = (dx / dist) * stretch;
        const fy = (dy / dist) * stretch;
        if (s !== km.draggingNode && s.id !== 'ODIN-RUNE-ROOT-FE-SYD') {
          s.vx += fx;
          s.vy += fy;
        }
        if (t !== km.draggingNode && t.id !== 'ODIN-RUNE-ROOT-FE-SYD') {
          t.vx -= fx;
          t.vy -= fy;
        }
      }

      for (let i = 0; i < count; i += 1) {
        const n = nodes[i];
        if (n === km.draggingNode || n.id === 'ODIN-RUNE-ROOT-FE-SYD') {
          if (n.id === 'ODIN-RUNE-ROOT-FE-SYD') {
            n.x = 0;
            n.y = 0;
          }
          n.vx = 0;
          n.vy = 0;
          continue;
        }
        n.vx *= 0.8;
        n.vy *= 0.8;
        const sp = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
        if (sp > 16) {
          n.vx = (n.vx / sp) * 16;
          n.vy = (n.vy / sp) * 16;
        }
        n.x += n.vx;
        n.y += n.vy;
      }

      km.alpha *= 0.958;
      return;
    }

    const repulsion = 2100;
    const cellSize = 110;
    const grid = new Map();

    for (let i = 0; i < count; i += 1) {
      const n = nodes[i];
      const gx = Math.floor(n.x / cellSize);
      const gy = Math.floor(n.y / cellSize);
      const key = `${gx},${gy}`;
      let arr = grid.get(key);
      if (!arr) {
        arr = [];
        grid.set(key, arr);
      }
      arr.push(n);
    }

    for (let i = 0; i < count; i += 1) {
      const a = nodes[i];
      if (a === km.draggingNode || a.id === 'ODIN-RUNE-ROOT-FE-SYD') continue;
      const gx = Math.floor(a.x / cellSize);
      const gy = Math.floor(a.y / cellSize);
      for (let dxCell = -2; dxCell <= 2; dxCell += 1) {
        for (let dyCell = -2; dyCell <= 2; dyCell += 1) {
          const cellNodes = grid.get(`${gx + dxCell},${gy + dyCell}`);
          if (!cellNodes) continue;
          for (let j = 0; j < cellNodes.length; j += 1) {
            const b = cellNodes[j];
            if (b === a) continue;
            let dx = a.x - b.x;
            let dy = a.y - b.y;
            let d2 = dx * dx + dy * dy;
            if (d2 < 4) {
              dx = ((hashString(a.id) % 7) - 3) || 1.2;
              dy = ((hashString(b.id) % 7) - 3) || -1.2;
              d2 = dx * dx + dy * dy;
            }
            if (d2 > 48000) continue;
            const dist = Math.sqrt(d2);
            const minSep = a.radius + b.radius + 28;
            const f = (repulsion / Math.max(d2, minSep * minSep)) * alpha * 0.65;
            a.vx += (dx / dist) * f;
            a.vy += (dy / dist) * f;
            if (dist < minSep) {
              const overlap = ((minSep - dist) / minSep) * 0.28;
              a.x += (dx / dist) * overlap * 6;
              a.y += (dy / dist) * overlap * 6;
            }
          }
        }
      }
      clampNodeToSectorForce(a, alpha);
    }

    // Spring forces along intra-limb edges
    for (let i = 0; i < km.filteredEdges.length; i += 1) {
      const e = km.filteredEdges[i];
      const s = km.simNodeById.get(e.source);
      const t = km.simNodeById.get(e.target);
      if (!s || !t) continue;
      if (s.sectorId && t.sectorId && s.sectorId !== t.sectorId && s.id !== 'ODIN-RUNE-ROOT-FE-SYD' && t.id !== 'ODIN-RUNE-ROOT-FE-SYD') {
        continue;
      }
      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const restLen = e.kind === 'meronym' ? 68 : e.kind === 'whisper_link' ? 92 : e.kind === 'vault_link' ? 110 : 84;
      const k = e.kind === 'vault_link' ? 0.045 : 0.036;
      const stretch = (dist - restLen) * k * alpha;
      const fx = (dx / dist) * stretch;
      const fy = (dy / dist) * stretch;
      if (s !== km.draggingNode && s.id !== 'ODIN-RUNE-ROOT-FE-SYD') {
        s.vx += fx;
        s.vy += fy;
      }
      if (t !== km.draggingNode && t.id !== 'ODIN-RUNE-ROOT-FE-SYD') {
        t.vx -= fx;
        t.vy -= fy;
      }
    }

    for (let i = 0; i < count; i += 1) {
      const n = nodes[i];
      if (n === km.draggingNode || n.id === 'ODIN-RUNE-ROOT-FE-SYD') {
        if (n.id === 'ODIN-RUNE-ROOT-FE-SYD') {
          n.x = 0;
          n.y = 0;
        }
        n.vx = 0;
        n.vy = 0;
        continue;
      }
      n.vx *= 0.8;
      n.vy *= 0.8;
      const maxSpeed = 16;
      const sp = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
      if (sp > maxSpeed) {
        n.vx = (n.vx / sp) * maxSpeed;
        n.vy = (n.vy / sp) * maxSpeed;
      }
      n.x += n.vx;
      n.y += n.vy;
    }

    km.alpha *= 0.968;
  }

  function screenToWorld(clientX, clientY, canvas) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - rect.width / 2) / km.camera.zoom + km.camera.x,
      y: (sy - rect.height / 2) / km.camera.zoom + km.camera.y,
      sx,
      sy,
    };
  }

  function drawNodeShape(ctx, node, r) {
    if (node.kind === 'card' || node.kind === 'hybrid') {
      // Hexagon
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const ang = (Math.PI / 3) * i - Math.PI / 6;
        const px = node.x + Math.cos(ang) * r;
        const py = node.y + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      return;
    }
    if (node.kind === 'frontier') {
      // Diamond
      ctx.beginPath();
      ctx.moveTo(node.x, node.y - r * 1.15);
      ctx.lineTo(node.x + r * 1.15, node.y);
      ctx.lineTo(node.x, node.y + r * 1.15);
      ctx.lineTo(node.x - r * 1.15, node.y);
      ctx.closePath();
      return;
    }
    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
  }

  function isMacroHullMode() {
    if (!km.swarmMode || km.swarmClusters.length === 0 || km.search.trim() || km.egoOnly) {
      return false;
    }
    if (km.data?.summary?.capped) return true;
    const totalCount = km.data?.summary?.totalVaultNodes ?? km.filteredNodes.length;
    if (totalCount > km.collapseThreshold) return true;
    return km.filteredNodes.length > 180 && km.camera.zoom < 0.58;
  }

  function findSwarmAtWorldPos(wx, wy) {
    if (!isMacroHullMode() || !Array.isArray(km.renderedHulls)) return null;
    let best = null;
    let bestD2 = Infinity;
    for (const h of km.renderedHulls) {
      const dx = wx - h.cx;
      const dy = wy - h.cy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= h.hullR * h.hullR && d2 < bestD2) {
        best = h;
        bestD2 = d2;
      }
    }
    return best;
  }

  let lastZBadgeKey = '';
  function computeZDepthPlane(zoom) {
    return { level: 3, text: `Zoom: ${zoom.toFixed(2)}x`, cls: 'pill cyan' };
  }

  function updateZDepthHud(zInfo) {
    if (zInfo.text === lastZBadgeKey) return;
    lastZBadgeKey = zInfo.text;
    const el = document.getElementById('kmap-kpi-zdepth');
    if (el) {
      el.textContent = zInfo.text;
      el.className = zInfo.cls;
    }
  }

  function drawConstellationFrame(nowMs) {
    const canvas = document.getElementById('kmap-canvas');
    if (!canvas || km.lens !== 'constellation') return;
    const parent = canvas.parentElement;
    if (!parent || parent.clientWidth === 0 || parent.clientHeight === 0) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = parent.clientWidth;
    const h = parent.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    if (km.needsFit && km.filteredNodes.length > 0) {
      fitToScreen();
    }

    // Smooth camera fly-to easing
    if (km.cameraTarget) {
      const lerp = 0.16;
      km.camera.x += (km.cameraTarget.x - km.camera.x) * lerp;
      km.camera.y += (km.cameraTarget.y - km.camera.y) * lerp;
      km.camera.zoom += (km.cameraTarget.zoom - km.camera.zoom) * lerp;
      if (
        Math.abs(km.cameraTarget.x - km.camera.x) < 1.2 &&
        Math.abs(km.cameraTarget.y - km.camera.y) < 1.2 &&
        Math.abs(km.cameraTarget.zoom - km.camera.zoom) < 0.015
      ) {
        km.camera.x = km.cameraTarget.x;
        km.camera.y = km.cameraTarget.y;
        km.camera.zoom = km.cameraTarget.zoom;
        km.cameraTarget = null;
      }
    }

    stepPhysics();
    const dt = km.lastFrameMs ? Math.max(0, Math.min(50, nowMs - km.lastFrameMs)) : 16;
    km.lastFrameMs = nowMs;
    km.packetPhase = (km.packetPhase + dt * 0.00055) % 1;

    if (!Number.isFinite(km.camera.x) || !Number.isFinite(km.camera.y) || !Number.isFinite(km.camera.zoom) || km.camera.zoom <= 0) {
      km.camera = { x: 0, y: 0, zoom: 1 };
      if (km.filteredNodes.length > 0) fitToScreen();
    }

    const zInfo = computeZDepthPlane(km.camera.zoom);
    updateZDepthHud(zInfo);

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    ctx.translate(w / 2, h / 2);
    ctx.scale(km.camera.zoom, km.camera.zoom);
    ctx.translate(-km.camera.x, -km.camera.y);

    const padWorld = 160 / Math.max(0.15, km.camera.zoom);
    const viewMinX = km.camera.x - (w / 2) / km.camera.zoom - padWorld;
    const viewMaxX = km.camera.x + (w / 2) / km.camera.zoom + padWorld;
    const viewMinY = km.camera.y - (h / 2) / km.camera.zoom - padWorld;
    const viewMaxY = km.camera.y + (h / 2) / km.camera.zoom + padWorld;
    const inViewport = (x, y, margin = 0) =>
      x >= viewMinX - margin && x <= viewMaxX + margin && y >= viewMinY - margin && y <= viewMaxY + margin;

    const activeFocusId = km.hoveredNodeId || km.selectedNodeId;
    const neighborSet = new Set();
    if (activeFocusId) {
      neighborSet.add(activeFocusId);
      for (const nItem of km.adjMap.get(activeFocusId) ?? []) {
        neighborSet.add(nItem.neighborId);
      }
    }

    // 1. Optional Fractal Z-Axis Astrolabe Rings & Yggdrasil Limb Guides
    if (km.showAstrolabeGrid) {
      const zRings = [
        { r: 230, tag: 'Z1' },
        { r: 480, tag: 'Z2' },
        { r: 780, tag: 'Z3' },
      ];
      const invSqrtZoom = 1 / Math.sqrt(Math.max(0.08, km.camera.zoom));
      ctx.save();
      for (const zr of zRings) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.lineWidth = 1 * invSqrtZoom;
        ctx.setLineDash([6 * invSqrtZoom, 10 * invSqrtZoom]);
        ctx.beginPath();
        ctx.arc(0, 0, zr.r, 0, Math.PI * 2);
        ctx.stroke();
        if (km.camera.zoom >= 0.2) {
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
          ctx.font = `600 ${Math.max(9, 10 * invSqrtZoom)}px ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.fillText(zr.tag, 0, -zr.r - 4);
        }
      }
      ctx.setLineDash([]);
      ctx.restore();

      // 2. Organic Yggdrasil Dendritic Limbs radiating from Odin Core (0, 0) to every Sector
      if (km.sectors.length > 0) {
        ctx.save();
        for (const sec of km.sectors) {
          ctx.strokeStyle = sec.color;
          ctx.globalAlpha = km.hoveredSwarmId === sec.id ? 0.56 : 0.2;
          ctx.lineWidth = (km.hoveredSwarmId === sec.id ? 3.8 : 2.2) * invSqrtZoom;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(sec.ctrlX, sec.ctrlY, sec.hubX, sec.hubY);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    const macroMode = isMacroHullMode();
    km.renderedHulls = [];
    const hullCentersBySwarm = new Map();

    // Auto-stream or reveal macro clusters progressively when user zooms down into Z2/Z3
    if (macroMode && km.camera.zoom >= 0.68 && nowMs > km.autoExpandCooldownMs) {
      const innerMinX = km.camera.x - (w * 0.42) / km.camera.zoom;
      const innerMaxX = km.camera.x + (w * 0.42) / km.camera.zoom;
      const innerMinY = km.camera.y - (h * 0.42) / km.camera.zoom;
      const innerMaxY = km.camera.y + (h * 0.42) / km.camera.zoom;
      for (const sec of km.sectors) {
        if (!km.expandedSwarmIds.has(sec.id) && !km.expandingSwarmIds.has(sec.id)) {
          if (sec.hubX >= innerMinX && sec.hubX <= innerMaxX && sec.hubY >= innerMinY && sec.hubY <= innerMaxY) {
            km.expandedSwarmIds.add(sec.id);
            if (km.data?.summary?.capped) {
              km.autoExpandCooldownMs = nowMs + 1200;
              expandClusterRemote(sec.id);
              break;
            } else {
              km.autoExpandCooldownMs = nowMs + 120;
            }
          }
        }
      }
    }

    if (macroMode) {
      const liveGroups = new Map();
      for (let i = 0; i < km.filteredNodes.length; i += 1) {
        const n = km.filteredNodes[i];
        const swId = n.swarmId || n.sectorId || `swarm:sig:${n.sig}`;
        let grp = liveGroups.get(swId);
        if (!grp) {
          grp = { count: 0, connected: 0, sumX: 0, sumY: 0 };
          liveGroups.set(swId, grp);
        }
        grp.count += 1;
        if ((n.degree || 0) > 0) grp.connected += 1;
        grp.sumX += n.x;
        grp.sumY += n.y;
      }

      for (const cl of km.swarmClusters) {
        const grp = liveGroups.get(cl.id);
        if (!grp || grp.count === 0) continue;
        const sec = km.sectorById.get(cl.id);
        const cx = sec ? sec.hubX : (cl.anchorX * 0.45) + (grp.sumX / grp.count) * 0.55;
        const cy = sec ? sec.hubY : (cl.anchorY * 0.45) + (grp.sumY / grp.count) * 0.55;
        const hullR = Math.max(48, Math.min(185, (sec ? sec.outerR * 0.22 : (cl.wellRadius || 100) * 0.85)));
        hullCentersBySwarm.set(cl.id, { cl, grp, cx, cy, hullR });
      }

      // Draw Physarum-style inter-swarm bridge arteries
      for (let i = 0; i < km.swarmBridges.length; i += 1) {
        const b = km.swarmBridges[i];
        const sH = hullCentersBySwarm.get(b.sourceSwarmId);
        const tH = hullCentersBySwarm.get(b.targetSwarmId);
        if (!sH || !tH) continue;
        const dx = tH.cx - sH.cx;
        const dy = tH.cy - sH.cy;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const cx = (sH.cx + tH.cx) / 2 - (dy / dist) * Math.min(70, dist * 0.12);
        const cy = (sH.cy + tH.cy) / 2 + (dx / dist) * Math.min(70, dist * 0.12);
        const col = AXIS_COLORS[b.axis] || '#38bdf8';

        ctx.save();
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.24 + Math.min(0.4, Math.log2(b.weight + 1) * 0.09);
        ctx.lineWidth = (1.2 + Math.min(4.2, Math.log2(b.weight + 1) * 1.05)) / Math.sqrt(km.camera.zoom);
        ctx.beginPath();
        ctx.moveTo(sH.cx, sH.cy);
        ctx.quadraticCurveTo(cx, cy, tH.cx, tH.cy);
        ctx.stroke();

        if (km.animateFlow && i < 20) {
          const ptT = (km.packetPhase + (i % 7) * 0.13) % 1;
          const inv = 1 - ptT;
          const dotX = inv * inv * sH.cx + 2 * inv * ptT * cx + ptT * ptT * tH.cx;
          const dotY = inv * inv * sH.cy + 2 * inv * ptT * cy + ptT * ptT * tH.cy;
          ctx.globalAlpha = 0.8;
          ctx.fillStyle = '#fde68a';
          ctx.beginPath();
          ctx.arc(dotX, dotY, 2.5 / Math.sqrt(km.camera.zoom), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 3. Batch Star-Field Points (60 FPS fast pass for collapsed macro clusters)
    if (macroMode) {
      const invZoomDot = Math.max(2.0, 2.5 / Math.sqrt(km.camera.zoom));
      for (let i = 0; i < km.filteredNodes.length; i += 1) {
        const n = km.filteredNodes[i];
        const swId = n.swarmId || n.sectorId || `swarm:sig:${n.sig}`;
        if (km.expandedSwarmIds.has(swId)) continue;
        if (!inViewport(n.x, n.y, 20)) continue;
        ctx.fillStyle = colorForNode(n);
        ctx.globalAlpha = n.swarmRole === 'fringe' ? 0.44 : 0.72;
        ctx.fillRect(n.x - invZoomDot * 0.5, n.y - invZoomDot * 0.5, invZoomDot, invZoomDot);
      }
      ctx.globalAlpha = 1;
    }

    // 4. Macro Canopy Badges (fade smoothly as Z zooms below 0.65)
    if (macroMode && km.camera.zoom < 0.72) {
      const canopyFade = km.camera.zoom < 0.5 ? 1 : Math.max(0.12, (0.72 - km.camera.zoom) / 0.22);
      for (const [swId, hInfo] of hullCentersBySwarm.entries()) {
        if (km.expandedSwarmIds.has(swId)) continue;
        const { cl, grp, cx, cy, hullR } = hInfo;
        km.renderedHulls.push({ ...cl, cx, cy, hullR, visibleCount: grp.count, connected: grp.connected });
        if (!inViewport(cx, cy, hullR)) continue;

        const isSourceBox = cl.kind === 'source_box';
        const isHovered = km.hoveredSwarmId === swId;
        const col = isSourceBox ? '#f59e0b' : categoryColor(cl.dominantCategory || cl.dominantSig);
        const connRatio = grp.count > 0 ? grp.connected / grp.count : 0;

        ctx.save();
        if (isSourceBox) {
          const boxW = hullR * 1.95;
          const boxH = hullR * 1.45;
          const bx = cx - boxW / 2;
          const by = cy - boxH / 2;
          const rad = Math.min(22, hullR * 0.22);
          ctx.fillStyle = col;
          ctx.globalAlpha = (isHovered ? 0.2 : 0.1) * canopyFade;
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') ctx.roundRect(bx, by, boxW, boxH, rad);
          else ctx.rect(bx, by, boxW, boxH);
          ctx.fill();

          ctx.strokeStyle = isHovered ? '#fde68a' : '#f59e0b';
          ctx.globalAlpha = (isHovered ? 0.96 : 0.76) * canopyFade;
          ctx.lineWidth = (isHovered ? 3.0 : 2.0) / Math.sqrt(km.camera.zoom);
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') ctx.roundRect(bx, by, boxW, boxH, rad);
          else ctx.rect(bx, by, boxW, boxH);
          ctx.stroke();

          const badgeFontPx = Math.min(hullR * 0.2, Math.max(8, 9 / Math.sqrt(Math.max(0.2, km.camera.zoom))));
          ctx.font = `700 ${badgeFontPx}px ui-monospace, monospace`;
          const badgeW = ctx.measureText('SOURCE BOX').width + 14;
          const badgeH = badgeFontPx + 6;
          ctx.fillStyle = '#d97706';
          ctx.globalAlpha = 0.94 * canopyFade;
          ctx.fillRect(cx - badgeW / 2, by - badgeH / 2, badgeW, badgeH);
          ctx.fillStyle = '#090d16';
          ctx.textAlign = 'center';
          ctx.fillText('SOURCE BOX', cx, by + badgeFontPx * 0.35);
        } else {
          ctx.fillStyle = col;
          ctx.globalAlpha = (isHovered ? 0.18 : 0.08) * canopyFade;
          ctx.beginPath();
          ctx.arc(cx, cy, hullR, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = isHovered ? '#ffffff' : col;
          ctx.globalAlpha = (isHovered ? 0.9 : 0.52) * canopyFade;
          ctx.lineWidth = (isHovered ? 2.6 : 1.4) / Math.sqrt(km.camera.zoom);
          ctx.beginPath();
          ctx.arc(cx, cy, hullR, 0, Math.PI * 2);
          ctx.stroke();

          if (connRatio > 0) {
            ctx.strokeStyle = '#10b981';
            ctx.globalAlpha = 0.82 * canopyFade;
            ctx.lineWidth = 2.4 / Math.sqrt(km.camera.zoom);
            ctx.beginPath();
            ctx.arc(cx, cy, hullR + 4 / km.camera.zoom, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * connRatio);
            ctx.stroke();
          }
        }

        const fontPx = Math.max(10.5, 12.2 / Math.sqrt(Math.max(0.2, km.camera.zoom)));
        const subFontPx = Math.max(8.5, 9.5 / Math.sqrt(Math.max(0.2, km.camera.zoom)));
        ctx.globalAlpha = 0.95 * canopyFade;
        ctx.font = `700 ${fontPx}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(6, 9, 15, 0.92)';
        ctx.fillText(cl.label, cx + 1, cy - 2);
        ctx.fillStyle = isHovered ? '#fde68a' : '#f8fafc';
        ctx.fillText(cl.label, cx, cy - 3);

        ctx.font = `600 ${subFontPx}px ui-monospace, monospace`;
        const clusterTotal = Math.max(grp.count, cl.memberCount || 0);
        const subText = km.expandingSwarmIds.has(swId)
          ? 'Expanding limb…'
          : `${clusterTotal} • ${grp.connected} linked`;
        ctx.fillStyle = 'rgba(6, 9, 15, 0.9)';
        ctx.fillText(subText, cx + 1, cy + subFontPx + 3);
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(subText, cx, cy + subFontPx + 2);
        ctx.restore();
      }
    }

    const shouldRenderFullEdge = (e) => {
      const sNode = km.simNodeById.get(e.source);
      const tNode = km.simNodeById.get(e.target);
      if (!sNode || !tNode) return false;
      if (km.pathEdgeKeys.has(`${e.source}::${e.target}`) || (activeFocusId && (e.source === activeFocusId || e.target === activeFocusId))) {
        return true;
      }
      if (!macroMode) {
        if ((sNode.zDepth || 2) > zInfo.level + 1 && (tNode.zDepth || 2) > zInfo.level + 1) return false;
        return true;
      }
      return km.expandedSwarmIds.has(sNode.swarmId) || km.expandedSwarmIds.has(tNode.swarmId);
    };

    // 5. Draw Active Viewport Edges (culled to viewport & Z-plane)
    for (let i = 0; i < km.filteredEdges.length; i += 1) {
      const e = km.filteredEdges[i];
      if (!shouldRenderFullEdge(e)) continue;
      const s = km.simNodeById.get(e.source);
      const t = km.simNodeById.get(e.target);
      if (!s || !t) continue;
      if (!inViewport(s.x, s.y, 40) && !inViewport(t.x, t.y, 40)) continue;
      const onPath = km.pathEdgeKeys.has(`${e.source}::${e.target}`);
      const isFocused = activeFocusId && (e.source === activeFocusId || e.target === activeFocusId);
      const baseColor = AXIS_COLORS[e.axis] || '#64748b';

      let alpha = activeFocusId ? (isFocused ? 0.92 : 0.1) : 0.38;
      if (onPath) alpha = 0.98;

      const dx = t.x - s.x;
      const dy = t.y - s.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const curveOffset = Math.min(20, dist * 0.08);
      const cx = (s.x + t.x) / 2 + nx * curveOffset;
      const cy = (s.y + t.y) / 2 + ny * curveOffset;

      ctx.save();
      ctx.strokeStyle = onPath ? '#fde047' : baseColor;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = onPath ? 2.8 / Math.sqrt(km.camera.zoom) : isFocused ? 1.9 : 1.05;
      if (e.kind === 'whisper_link' || e.isSecret) {
        ctx.setLineDash([4, 4]);
      }
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.quadraticCurveTo(cx, cy, t.x, t.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const arrowT = 0.84;
      const px = (1 - arrowT) * (1 - arrowT) * s.x + 2 * (1 - arrowT) * arrowT * cx + arrowT * arrowT * t.x;
      const py = (1 - arrowT) * (1 - arrowT) * s.y + 2 * (1 - arrowT) * arrowT * cy + arrowT * arrowT * t.y;
      const tx = 2 * (1 - arrowT) * (cx - s.x) + 2 * arrowT * (t.x - cx);
      const ty = 2 * (1 - arrowT) * (cy - s.y) + 2 * arrowT * (t.y - cy);
      const ang = Math.atan2(ty, tx);
      const arrowLen = onPath ? 7 : 5;
      ctx.fillStyle = onPath ? '#fde047' : baseColor;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - arrowLen * Math.cos(ang - 0.45), py - arrowLen * Math.sin(ang - 0.45));
      ctx.lineTo(px - arrowLen * Math.cos(ang + 0.45), py - arrowLen * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();

      if ((isFocused || onPath) && km.camera.zoom > 0.48) {
        ctx.globalAlpha = 0.9;
        ctx.font = `600 ${Math.max(8, 9.5 / Math.sqrt(km.camera.zoom))}px ui-monospace, monospace`;
        ctx.fillStyle = onPath ? '#fef08a' : '#cbd5e1';
        ctx.textAlign = 'center';
        ctx.fillText(e.relation, cx, cy - 3);
      }

      if (km.animateFlow && (isFocused || onPath)) {
        const ptT = (km.packetPhase + (i % 5) * 0.17) % 1;
        const inv = 1 - ptT;
        const dotX = inv * inv * s.x + 2 * inv * ptT * cx + ptT * ptT * t.x;
        const dotY = inv * inv * s.y + 2 * inv * ptT * cy + ptT * ptT * t.y;
        ctx.globalAlpha = 1;
        ctx.fillStyle = onPath ? '#fef08a' : '#ffffff';
        ctx.beginPath();
        ctx.arc(dotX, dotY, onPath ? 3.2 : 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Odin Core Center Emblem at (0, 0)
    const coreBreath = (Math.sin(nowMs * 0.0022) + 1) * 0.5;
    if (inViewport(0, 0, 55)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 184, 65, 0.35)';
      ctx.lineWidth = 1.6 / Math.sqrt(km.camera.zoom);
      ctx.beginPath();
      ctx.arc(0, 0, 28 + coreBreath * 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.3)';
      ctx.beginPath();
      ctx.arc(0, 0, 38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 7. Collect Viewport Detail Nodes + Progressive Non-Overlapping Labels
    const pulseAmt = (Math.sin(nowMs * 0.005) + 1) * 0.5;
    const rawDetailNodes = [];
    for (let i = 0; i < km.filteredNodes.length; i += 1) {
      const node = km.filteredNodes[i];
      if (!inViewport(node.x, node.y, node.radius + 16)) continue;
      const swId = node.swarmId || node.sectorId || `swarm:sig:${node.sig}`;
      const isForcePinned =
        node.id === km.selectedNodeId ||
        node.id === km.hoveredNodeId ||
        km.pathNodeIds.has(node.id) ||
        neighborSet.has(node.id) ||
        node.id === 'ODIN-RUNE-ROOT-FE-SYD';
      if (macroMode && !km.expandedSwarmIds.has(swId) && !isForcePinned) continue;
      rawDetailNodes.push(node);
    }

    const modelApi = window.OdinLiveGraphModel;
    const detailNodes =
      rawDetailNodes.length > km.maxVisibleNodes && modelApi?.selectCappedVisibleNodes
        ? modelApi.selectCappedVisibleNodes(rawDetailNodes, {
          maxVisibleNodes: km.maxVisibleNodes,
          collapseThreshold: km.collapseThreshold,
          expandedClusterIds: km.expandedSwarmIds,
          focusNodeIds: neighborSet,
        }).visibleNodes
        : rawDetailNodes;

    const labelBudgetIds = new Set();
    if (km.showLabels) {
      const maxAutoLabels = km.camera.zoom >= 1.25 ? 95 : km.camera.zoom >= 0.7 ? 52 : 24;
      const ranked = detailNodes
        .slice()
        .sort(
          (a, b) =>
            ((b.id === 'ODIN-RUNE-ROOT-FE-SYD' ? 500 : b.swarmRole === 'hub' ? 80 : 0) + (b.degree || 0) * 3 + (b.kind === 'hybrid' ? 12 : 0)) -
            ((a.id === 'ODIN-RUNE-ROOT-FE-SYD' ? 500 : a.swarmRole === 'hub' ? 80 : 0) + (a.degree || 0) * 3 + (a.kind === 'hybrid' ? 12 : 0)),
        );
      for (let i = 0; i < ranked.length && i < maxAutoLabels; i += 1) {
        labelBudgetIds.add(ranked[i].id);
      }
    }
    const placedLabelBoxes = [];

    for (let i = 0; i < detailNodes.length; i += 1) {
      const node = detailNodes[i];
      const isSelected = node.id === km.selectedNodeId;
      const isHovered = node.id === km.hoveredNodeId;
      const onPath = km.pathNodeIds.has(node.id);
      const isDimmed = activeFocusId && !neighborSet.has(node.id) && !onPath;
      const col = colorForNode(node);

      ctx.save();
      ctx.globalAlpha = isDimmed ? 0.18 : 1;

      if (detailNodes.length <= 450 && (node.whisperCount > 0 || node.isStub) && km.includeWhispers) {
        const baseR = Math.max(1, Number(node.radius) || 6);
        ctx.save();
        ctx.strokeStyle = '#fb923c';
        ctx.globalAlpha = isDimmed ? 0.12 : 0.35 + pulseAmt * 0.45;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(node.x, node.y, Math.max(1, baseR + 3.5 + pulseAmt * 2.5), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (node.boundaryState === 'sealed' || node.boundaryState === 'isolated') {
        const baseR = Math.max(1, Number(node.radius) || 6);
        ctx.save();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([3, 2.5]);
        ctx.beginPath();
        ctx.arc(node.x, node.y, Math.max(1, baseR + 5), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (node.isProvisional) {
        const baseR = Math.max(1, Number(node.radius) || 6);
        ctx.save();
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(node.x, node.y, Math.max(1, baseR + 4), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (node._bornAtMs) {
        const bornElapsed = Math.max(0, nowMs - node._bornAtMs);
        if (bornElapsed < 1800) {
          const life = Math.max(0, Math.min(1, 1 - bornElapsed / 1800));
          const bornRadius = Math.max(1, (Number(node.radius) || 6) + 4 + (1 - life) * 7);
          ctx.save();
          ctx.strokeStyle = '#22d3ee';
          ctx.globalAlpha = Math.max(0.08, life * 0.8);
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(node.x, node.y, bornRadius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      drawNodeShape(ctx, node, node.radius);
      ctx.fillStyle = '#0b1220';
      ctx.fill();
      ctx.fillStyle = col;
      ctx.globalAlpha = isDimmed ? 0.15 : node.kind === 'synset' ? 0.82 : 0.94;
      ctx.fill();

      ctx.globalAlpha = isDimmed ? 0.2 : 1;
      ctx.lineWidth = isSelected || isHovered || onPath ? 2.6 : node.kind === 'hybrid' ? 2.2 : 1.3;
      ctx.strokeStyle = onPath
        ? '#fde047'
        : isSelected || isHovered
          ? '#ffffff'
          : node.kind === 'hybrid'
            ? '#f5b841'
            : '#0f172a';
      ctx.stroke();

      const shouldLabel =
        isSelected ||
        isHovered ||
        onPath ||
        neighborSet.has(node.id) ||
        labelBudgetIds.has(node.id);
      if (shouldLabel && km.showLabels) {
        const baseLabel = node.isProvisional ? `${node.label} [PROV]` : node.label;
        const label = baseLabel.length > 26 ? `${baseLabel.slice(0, 24)}…` : baseLabel;
        const fontPx = Math.max(9, 10.5 / Math.sqrt(Math.max(0.55, km.camera.zoom)));
        ctx.font = `${isSelected || node.kind !== 'synset' ? '700' : '500'} ${fontPx}px Inter, system-ui, sans-serif`;
        const textW = ctx.measureText(label).width + 8;
        const lx = node.x;
        const ly = node.y + node.radius + 11;
        const lBox = { x1: lx - textW * 0.5, y1: ly - fontPx, x2: lx + textW * 0.5, y2: ly + 3 };
        const alwaysShow = isSelected || isHovered || onPath || node.id === 'ODIN-RUNE-ROOT-FE-SYD';
        let overlaps = false;
        if (!alwaysShow) {
          for (let b = 0; b < placedLabelBoxes.length; b += 1) {
            const p = placedLabelBoxes[b];
            if (lBox.x1 < p.x2 && lBox.x2 > p.x1 && lBox.y1 < p.y2 && lBox.y2 > p.y1) {
              overlaps = true;
              break;
            }
          }
        }
        if (!overlaps) {
          placedLabelBoxes.push(lBox);
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(6, 9, 15, 0.85)';
          ctx.fillText(label, lx + 0.8, ly + 0.8);
          ctx.fillStyle = isSelected || onPath ? '#fde68a' : node.kind === 'frontier' ? '#fed7aa' : '#e2e8f0';
          ctx.fillText(label, lx, ly);
        }
      }

      ctx.restore();
    }

    // 8. Minimalist Pooled Multi-Organ Thinking FX (<= 24 active)
    if (km.thinkingFx.length > 0) {
      const survivors = [];
      for (const fx of km.thinkingFx) {
        const elapsed = nowMs - fx.createdMs;
        if (elapsed >= fx.durationMs) continue;
        survivors.push(fx);
        const t = Math.max(0, Math.min(1, elapsed / fx.durationMs));
        const fade = 1 - t;

        ctx.save();
        if (fx.kind === 'sleep') {
          ctx.strokeStyle = '#10b981';
          ctx.globalAlpha = fade * 0.55;
          ctx.lineWidth = 3 / Math.sqrt(km.camera.zoom);
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(40, t * fx.maxRadius), 0, Math.PI * 2);
          ctx.stroke();
        } else if (fx.kind === 'valkyrie') {
          const cols = ['#f5b841', '#22d3ee', '#ef4444'];
          for (let b = 0; b < 3; b += 1) {
            const angOff = (b - 1) * 0.28;
            const d = Math.hypot(fx.targetX - fx.fromX, fx.targetY - fx.fromY) || 180;
            const baseA = Math.atan2(fx.targetY - fx.fromY, fx.targetX - fx.fromX);
            const mx = (fx.fromX + fx.targetX) * 0.5 + Math.cos(baseA + Math.PI / 2) * Math.sin(angOff) * d * 0.45;
            const my = (fx.fromY + fx.targetY) * 0.5 + Math.sin(baseA + Math.PI / 2) * Math.sin(angOff) * d * 0.45;
            const inv = 1 - t;
            const px = inv * inv * fx.fromX + 2 * inv * t * mx + t * t * fx.targetX;
            const py = inv * inv * fx.fromY + 2 * inv * t * my + t * t * fx.targetY;
            ctx.strokeStyle = cols[b];
            ctx.globalAlpha = fade * 0.65;
            ctx.lineWidth = 1.6 / Math.sqrt(km.camera.zoom);
            ctx.beginPath();
            ctx.moveTo(fx.fromX, fx.fromY);
            ctx.quadraticCurveTo(mx, my, fx.targetX, fx.targetY);
            ctx.stroke();
            ctx.fillStyle = cols[b];
            ctx.globalAlpha = fade;
            ctx.beginPath();
            ctx.arc(px, py, 3.6 / Math.sqrt(km.camera.zoom), 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (fx.kind === 'ymir' || fx.kind === 'cortex') {
          ctx.strokeStyle = '#a78bfa';
          ctx.globalAlpha = fade * 0.78;
          ctx.setLineDash([6, 4]);
          ctx.lineWidth = 2.2 / Math.sqrt(km.camera.zoom);
          ctx.beginPath();
          ctx.moveTo(fx.fromX, fx.fromY);
          ctx.quadraticCurveTo(fx.ctrlX, fx.ctrlY, fx.targetX, fx.targetY);
          ctx.stroke();
          ctx.setLineDash([]);
        } else if (fx.kind === 'huginn' || fx.kind === 'gar') {
          const inv = 1 - t;
          const bx = inv * inv * fx.fromX + 2 * inv * t * fx.ctrlX + t * t * fx.targetX;
          const by = inv * inv * fx.fromY + 2 * inv * t * fx.ctrlY + t * t * fx.targetY;
          ctx.strokeStyle = '#67e8f9';
          ctx.globalAlpha = fade * 0.72;
          ctx.lineWidth = 2.4 / Math.sqrt(km.camera.zoom);
          ctx.beginPath();
          ctx.moveTo(fx.fromX, fx.fromY);
          ctx.quadraticCurveTo(fx.ctrlX, fx.ctrlY, fx.targetX, fx.targetY);
          ctx.stroke();
          ctx.fillStyle = '#fde047';
          ctx.globalAlpha = fade;
          ctx.beginPath();
          ctx.arc(bx, by, 4.2 / Math.sqrt(km.camera.zoom), 0, Math.PI * 2);
          ctx.fill();
        } else {
          // ingest bloom
          ctx.strokeStyle = fx.color || '#14b8a6';
          ctx.globalAlpha = fade * 0.85;
          ctx.lineWidth = 2.0 / Math.sqrt(km.camera.zoom);
          ctx.beginPath();
          ctx.arc(fx.targetX, fx.targetY, 10 + t * 28, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
      km.thinkingFx = survivors;
    }

    ctx.restore();

    // 9. Screen-Space Corner Radar Minimap (Bottom-Right 124x124)
    if (w >= 420 && h >= 320 && km.filteredNodes.length > 0) {
      const mSize = 124;
      const mx = w - mSize - 14;
      const my = h - mSize - 14;
      let maxWorldR = 620;
      for (const sec of km.sectors) {
        if (sec.outerR > maxWorldR) maxWorldR = sec.outerR;
      }
      const scaleR = (mSize * 0.43) / maxWorldR;
      const mcx = mx + mSize * 0.5;
      const mcy = my + mSize * 0.5;
      km.minimapRect = { x: mx, y: my, size: mSize, cx: mcx, cy: mcy, scaleR };

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = 'rgba(7, 10, 17, 0.84)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') ctx.roundRect(mx, my, mSize, mSize, 10);
      else ctx.rect(mx, my, mSize, mSize);
      ctx.fill();
      ctx.stroke();
      ctx.clip();

      // Sector rays inside radar
      for (const sec of km.sectors) {
        const rayR = Math.min(maxWorldR * 0.94, sec.outerR * 0.85) * scaleR;
        ctx.strokeStyle = sec.color;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(mcx, mcy);
        ctx.lineTo(mcx + Math.cos(sec.thetaMid) * rayR, mcy + Math.sin(sec.thetaMid) * rayR);
        ctx.stroke();
      }

      // Sampled node dots inside radar
      const dotStep = Math.max(1, Math.floor(km.filteredNodes.length / 180));
      for (let i = 0; i < km.filteredNodes.length; i += dotStep) {
        const n = km.filteredNodes[i];
        ctx.fillStyle = colorForNode(n);
        ctx.globalAlpha = 0.55;
        ctx.fillRect(mcx + n.x * scaleR - 0.75, mcy + n.y * scaleR - 0.75, 1.5, 1.5);
      }

      // Odin Core dot
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#f5b841';
      ctx.beginPath();
      ctx.arc(mcx, mcy, 3, 0, Math.PI * 2);
      ctx.fill();

      // Current camera viewport indicator box (strictly clamped within radar bounds)
      const rawVx = mcx + (km.camera.x - (w * 0.5) / km.camera.zoom) * scaleR;
      const rawVy = mcy + (km.camera.y - (h * 0.5) / km.camera.zoom) * scaleR;
      const rawVw = Math.max(8, (w / km.camera.zoom) * scaleR);
      const rawVh = Math.max(8, (h / km.camera.zoom) * scaleR);
      const clampedX1 = Math.max(mx + 2, Math.min(mx + mSize - 10, rawVx));
      const clampedY1 = Math.max(my + 2, Math.min(my + mSize - 10, rawVy));
      const clampedX2 = Math.max(clampedX1 + 8, Math.min(mx + mSize - 2, rawVx + rawVw));
      const clampedY2 = Math.max(clampedY1 + 8, Math.min(my + mSize - 2, rawVy + rawVh));
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(clampedX1, clampedY1, clampedX2 - clampedX1, clampedY2 - clampedY1);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 8.5px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('RADAR', mx + 7, my + 12);
      ctx.restore();
    } else {
      km.minimapRect = null;
    }
  }

  function stopAnimationLoop() {
    if (km.rafId) {
      cancelAnimationFrame(km.rafId);
      km.rafId = 0;
    }
  }

  function startAnimationLoop() {
    if (km.rafId) return;
    const tick = (now) => {
      km.rafId = 0;
      const ws = document.getElementById('ws-kmap');
      if (!ws || !ws.classList.contains('active') || km.lens !== 'constellation') return;
      drawConstellationFrame(Math.max(Number(now) || 0, performance.now()));
      const shouldKeepTicking =
        km.liveIngest.active ||
        km.cameraTarget !== null ||
        km.thinkingFx.length > 0 ||
        (km.physicsRunning && km.alpha >= 0.008) ||
        km.draggingNode !== null ||
        (km.animateFlow && (km.selectedNodeId !== null || km.hoveredNodeId !== null || km.pathNodeIds.size > 0 || isMacroHullMode())) ||
        (km.includeWhispers && km.filteredNodes.length <= 450);
      if (shouldKeepTicking) {
        km.rafId = requestAnimationFrame(tick);
      }
    };
    km.rafId = requestAnimationFrame(tick);
  }

    function renderConstellationNow() {
      const ws = document.getElementById('ws-kmap');
      const canvas = document.getElementById('kmap-canvas');
      const parent = canvas?.parentElement;
      if (ws && ws.classList.contains('active') && km.lens === 'constellation') {
        if (!parent || parent.clientWidth === 0 || parent.clientHeight === 0) {
          requestAnimationFrame(() => {
            if (km.needsFit && km.filteredNodes.length > 0) fitToScreen();
            drawConstellationFrame(performance.now());
          });
        } else {
          drawConstellationFrame(performance.now());
        }
      }
      startAnimationLoop();
    }

    function findNodeAtWorldPos(wx, wy) {
      const macro = isMacroHullMode();
      for (let i = km.filteredNodes.length - 1; i >= 0; i -= 1) {
        const n = km.filteredNodes[i];
        if (macro && !km.expandedSwarmIds.has(n.swarmId) && n.id !== 'ODIN-RUNE-ROOT-FE-SYD') {
          continue;
        }
        const dx = wx - n.x;
        const dy = wy - n.y;
        const hitR = Math.max(10, n.radius + 4 / Math.max(0.5, km.camera.zoom));
        if (dx * dx + dy * dy <= hitR * hitR) return n;
      }
      return null;
    }

    function showTooltip(html, sx, sy) {
      const tip = document.getElementById('kmap-tooltip');
      if (!tip) return;
      tip.innerHTML = html;
      tip.style.display = 'block';
      const host = document.getElementById('kmap-viewport');
      const maxW = (host?.clientWidth || 700) - 290;
      const maxH = (host?.clientHeight || 500) - 110;
      tip.style.left = `${Math.max(10, Math.min(maxW, sx + 14))}px`;
      tip.style.top = `${Math.max(10, Math.min(maxH, sy + 14))}px`;
    }

    function hideTooltip() {
      const tip = document.getElementById('kmap-tooltip');
      if (tip) tip.style.display = 'none';
    }

    function nodeTooltipHtml(n) {
      return `
      <div style="display:flex; justify-content:space-between; gap:8px; align-items:center; margin-bottom:4px;">
        <strong style="color:#fde68a;">${escapeHtml(n.label)}</strong>
        <span class="pill gold" style="padding:0 5px; font-size:9.5px;">${escapeHtml(n.sig)} • ${escapeHtml(n.kind)}</span>
      </div>
      ${n.isProvisional ? `<div style="margin-bottom:4px;"><span class="pill gold" style="padding:0 6px; font-size:9.5px; border-color:#f59e0b; color:#fbbf24;">PROVISIONAL (${Number(n.provisionalScore ?? 1)}/3)</span></div>` : ''}
      <div class="muted" style="font-size:10.5px;">${escapeHtml(n.category)} • deg ${n.degree} • cov ${n.completenessPct}%</div>
      ${n.whisperCount ? `<div style="color:#fdba74; font-size:10.5px; margin-top:2px;">⚠ ${n.whisperCount} active epistemic whisper(s)</div>` : ''}
      ${n.summary ? `<div style="margin-top:4px; color:#e2e8f0;">${escapeHtml(n.summary.slice(0, 140))}</div>` : ''}
    `;
    }

    // ── LENS 2: Yggdrasil Radial Sunburst (Interactive SVG) ─────────────────────

    function findSubtreeById(node, targetId) {
      if (!node) return null;
      if (node.id === targetId || node.nodeId === targetId) return node;
      for (const c of node.children ?? []) {
        const hit = findSubtreeById(c, targetId);
        if (hit) return hit;
      }
      return null;
    }

    function findSubtreePath(node, targetId, trail = []) {
      if (!node) return null;
      const nextTrail = [...trail, node];
      if (node.id === targetId || node.nodeId === targetId) return nextTrail;
      for (const c of node.children ?? []) {
        const hit = findSubtreePath(c, targetId, nextTrail);
        if (hit) return hit;
      }
      return null;
    }

    function polarToCartesian(cx, cy, r, angleRad) {
      return {
        x: cx + r * Math.cos(angleRad),
        y: cy + r * Math.sin(angleRad),
      };
    }

    function describeAnnularSector(cx, cy, rIn, rOut, startAng, endAng) {
      const span = endAng - startAng;
      if (span >= Math.PI * 1.999) {
        const mid = startAng + Math.PI;
        return `${describeAnnularSector(cx, cy, rIn, rOut, startAng, mid)} ${describeAnnularSector(cx, cy, rIn, rOut, mid, endAng)}`;
      }
      const p1 = polarToCartesian(cx, cy, rOut, startAng);
      const p2 = polarToCartesian(cx, cy, rOut, endAng);
      const p3 = polarToCartesian(cx, cy, rIn, endAng);
      const p4 = polarToCartesian(cx, cy, rIn, startAng);
      const largeArc = span > Math.PI ? 1 : 0;
      return [
        `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
        `A ${rOut.toFixed(2)} ${rOut.toFixed(2)} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
        `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
        `A ${rIn.toFixed(2)} ${rIn.toFixed(2)} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
        'Z',
      ].join(' ');
    }

    function renderSunburst() {
      const host = document.getElementById('kmap-svg-host');
      if (!host || !km.data?.taxonomyTree) return;
      const rootTree = km.data.taxonomyTree;
      const focusId = km.sunburstTrail[km.sunburstTrail.length - 1] || rootTree.id;
      const activeRoot = findSubtreeById(rootTree, focusId) || rootTree;

      const size = Math.max(460, Math.min(host.clientWidth || 680, host.clientHeight || 620) - 24);
      const cx = size / 2;
      const cy = size / 2;
      const maxRings = 5;
      const innerHubR = size * 0.125;
      const ringStep = (size * 0.45 - innerHubR) / maxRings;

      const wedges = [];
      const walk = (node, depth, a0, a1) => {
        if (depth > maxRings) return;
        const children = node.children ?? [];
        if (depth > 0) {
          const kmMatch = node.nodeId ? km.nodesById.get(node.nodeId) : null;
          const fillCol = kmMatch
            ? colorForNode(kmMatch)
            : km.colorBy === 'kind'
              ? KIND_COLORS[node.kind] || '#14b8a6'
              : categoryColor(node.category || node.sig);
          wedges.push({ node, depth, a0, a1, fillCol });
        }
        if (children.length === 0 || depth >= maxRings) return;
        const totalW = children.reduce((acc, c) => acc + Math.max(1, c.leafWeight), 0);
        let cursor = a0;
        for (const ch of children) {
          const span = ((a1 - a0) * Math.max(1, ch.leafWeight)) / totalW;
          walk(ch, depth + 1, cursor, cursor + span);
          cursor += span;
        }
      };
      walk(activeRoot, 0, -Math.PI / 2, Math.PI * 1.5);

      const sectorsSvg = wedges
        .map((w) => {
          const rIn = innerHubR + (w.depth - 1) * ringStep + 2;
          const rOut = innerHubR + w.depth * ringStep - 1.5;
          const span = w.a1 - w.a0;
          const pad = Math.min(0.012, span * 0.08);
          const sA = w.a0 + pad;
          const eA = w.a1 - pad;
          if (eA <= sA) return '';
          const d = describeAnnularSector(cx, cy, rIn, rOut, sA, eA);
          const midA = (sA + eA) / 2;
          const midR = (rIn + rOut) / 2;
          const labelPos = polarToCartesian(cx, cy, midR, midA);
          const arcPx = midR * (eA - sA);
          const showTxt = arcPx > 26;
          let rotDeg = (midA * 180) / Math.PI;
          if (rotDeg > 90 && rotDeg < 270) rotDeg += 180;
          const labelTxt = w.node.label.length > 13 ? `${w.node.label.slice(0, 11)}…` : w.node.label;
          const strokeCol = w.node.whisperCount > 0 || w.node.isStub ? '#fb923c' : '#06090f';
          const strokeW = w.node.whisperCount > 0 || w.node.isStub ? 2.1 : 1.1;
          return `
          <g class="km-sb-wedge" data-sb-id="${escapeHtml(w.node.id)}" data-sb-node="${escapeHtml(w.node.nodeId || '')}" style="cursor:pointer;">
            <path d="${d}" fill="${w.fillCol}" fill-opacity="0.86" stroke="${strokeCol}" stroke-width="${strokeW}" />
            ${showTxt ? `<text x="${labelPos.x.toFixed(1)}" y="${labelPos.y.toFixed(1)}" fill="#06090f" font-size="10" font-weight="700" text-anchor="middle" dominant-baseline="middle" transform="rotate(${rotDeg.toFixed(1)} ${labelPos.x.toFixed(1)} ${labelPos.y.toFixed(1)})">${escapeHtml(labelTxt)}</text>` : ''}
          </g>
        `;
        })
        .join('');

      const rootLabel = activeRoot.label.length > 16 ? `${activeRoot.label.slice(0, 14)}…` : activeRoot.label;
      host.innerHTML = `
      <svg id="kmap-active-svg" viewBox="0 0 ${size} ${size}" style="width:100%; max-width:${size}px; max-height:100%; height:auto;">
        <g id="kmap-sb-up" style="cursor:pointer;">
          <circle cx="${cx}" cy="${cy}" r="${innerHubR - 3}" fill="#0f172a" stroke="#f5b841" stroke-width="2" />
          <text x="${cx}" y="${cy - 6}" fill="#fde68a" font-size="11.5" font-weight="700" text-anchor="middle">${escapeHtml(rootLabel)}</text>
          <text x="${cx}" y="${cy + 11}" fill="#94a3b8" font-size="9.5" text-anchor="middle">${activeRoot.id !== rootTree.id ? 'Click center ↑ up' : `${activeRoot.leafWeight} leaves`}</text>
        </g>
        ${sectorsSvg}
      </svg>
    `;

      document.getElementById('kmap-sb-up')?.addEventListener('click', () => {
        if (activeRoot.id === rootTree.id) return;
        const trail = findSubtreePath(rootTree, activeRoot.id) ?? [];
        if (trail.length >= 2) {
          const parent = trail[trail.length - 2];
          km.sunburstTrail = parent.id === rootTree.id ? [] : [parent.id];
        } else {
          km.sunburstTrail = [];
        }
        renderBreadcrumbs();
        renderSunburst();
      });

      host.querySelectorAll('.km-sb-wedge').forEach((g) => {
        const sbId = g.getAttribute('data-sb-id');
        const nodeId = g.getAttribute('data-sb-node');
        g.addEventListener('mouseenter', (ev) => {
          const sub = findSubtreeById(rootTree, sbId);
          if (!sub) return;
          const rect = document.getElementById('kmap-viewport')?.getBoundingClientRect();
          const sx = rect ? ev.clientX - rect.left : 40;
          const sy = rect ? ev.clientY - rect.top : 40;
          const kmMatch = nodeId ? km.nodesById.get(nodeId) : null;
          showTooltip(
            kmMatch
              ? nodeTooltipHtml(kmMatch)
              : `<strong>${escapeHtml(sub.label)}</strong><br><span class="muted">${escapeHtml(sub.sig)} • ${sub.children?.length ?? 0} direct subtypes • ${sub.leafWeight} descendants</span>`,
            sx,
            sy,
          );
        });
        g.addEventListener('mouseleave', hideTooltip);
        g.addEventListener('click', () => {
          hideTooltip();
          const sub = findSubtreeById(rootTree, sbId);
          if (nodeId && km.nodesById.has(nodeId)) {
            km.selectedNodeId = nodeId;
            km.selectedSig = null;
            km.selectedRibbon = null;
            renderInspector();
          } else if (km.selectedNodeId) {
            km.selectedNodeId = null;
            renderInspector();
          }
          if (sub && (sub.children?.length ?? 0) > 0) {
            km.sunburstTrail = [sub.id];
            renderBreadcrumbs();
            renderSunburst();
          }
        });
      });
    }

    // ── LENS 3: SIG Galaxy & Coverage Atlas ─────────────────────────────────────

    function renderSigAtlas() {
      const host = document.getElementById('kmap-svg-host');
      if (!host) return;
      const clusters = (km.data?.sigAtlas ?? []).filter((b) => {
        if (km.sigFilter !== 'ALL' && b.sig !== km.sigFilter) return false;
        if (km.search.trim()) {
          const q = km.search.trim().toLowerCase();
          return (
            b.sig.toLowerCase().includes(q) ||
            b.label.toLowerCase().includes(q) ||
            b.category.toLowerCase().includes(q) ||
            b.items.some((it) => it.label.toLowerCase().includes(q))
          );
        }
        return true;
      });

      if (clusters.length === 0) {
        host.innerHTML = '<div class="muted">No SIG domains match the current filter.</div>';
        return;
      }

      const maxCount = Math.max(1, ...clusters.map((c) => c.totalCount));
      host.innerHTML = `
      <div class="kmap-atlas-grid" style="align-self:flex-start;">
        ${clusters
          .map((c) => {
            const relSize = Math.sqrt(c.totalCount / maxCount);
            const minW = Math.round(180 + relSize * 140);
            const catCol = categoryColor(c.category);
            const covCol = colorForCompleteness(c.avgCompletenessPct);
            const isSel = km.selectedSig === c.sig;
            return `
            <div class="kmap-atlas-tile ${isSel ? 'selected' : ''}" data-atlas-sig="${escapeHtml(c.sig)}" style="flex: ${Math.max(1, Math.round(relSize * 3))} 1 ${minW}px; border-top: 3px solid ${catCol};">
              <div>
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                  <span class="pill" style="border-color:${catCol}; color:${catCol}; font-size:11px; font-weight:700;">${escapeHtml(c.sig)}</span>
                  <span class="pill gold" style="font-size:10px;">${c.totalCount} node${c.totalCount === 1 ? '' : 's'}</span>
                </div>
                <div style="font-weight:700; font-size:12.5px; color:#f8fafc; margin-top:6px;">${escapeHtml(c.label)}</div>
                <div class="muted" style="font-size:10.5px;">${escapeHtml(c.category)}</div>
              </div>
              <div style="display:flex; flex-direction:column; gap:5px;">
                <div style="display:flex; justify-content:space-between; font-size:10.5px; font-family:var(--mono);">
                  <span>Cards:${c.cardCount + c.hybridCount} • Syn:${c.synsetCount} • Gaps:${c.whisperCount + c.frontierCount}</span>
                  <span style="color:${covCol};">${c.avgCompletenessPct}%</span>
                </div>
                <div class="kmap-progress"><div class="kmap-progress-fill" style="width:${c.avgCompletenessPct}%; background:${covCol};"></div></div>
                <div class="muted" style="font-size:10px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                  Top: ${escapeHtml(c.items.slice(0, 3).map((x) => x.label).join(', '))}
                </div>
              </div>
            </div>`;
          })
          .join('')}
      </div>
    `;

      host.querySelectorAll('[data-atlas-sig]').forEach((tile) => {
        tile.addEventListener('click', () => {
          km.selectedSig = tile.getAttribute('data-atlas-sig');
          km.selectedNodeId = null;
          km.selectedRibbon = null;
          renderSigAtlas();
          renderInspector();
        });
      });
    }

    // ── LENS 4: Cross-SIG Relation Chord Diagram (Interactive SVG) ──────────────

    function renderChordDiagram() {
      const host = document.getElementById('kmap-svg-host');
      if (!host || !km.data?.chordMatrix) return;
      const { domains = [], ribbons = [] } = km.data.chordMatrix;
      if (domains.length === 0) {
        host.innerHTML = '<div class="muted">No SIG relations to display yet.</div>';
        return;
      }

      const size = Math.max(460, Math.min(host.clientWidth || 660, host.clientHeight || 600) - 24);
      const cx = size / 2;
      const cy = size / 2;
      const rOut = size * 0.4;
      const rIn = rOut - 18;
      const totalWeight = domains.reduce((acc, d) => acc + Math.max(1, d.edgeVolume || d.nodeCount), 0);
      const gapAng = Math.min(0.06, 0.4 / Math.max(2, domains.length));
      const usableSpan = Math.PI * 2 - gapAng * domains.length;

      const arcInfo = new Map();
      let curAng = -Math.PI / 2;
      for (const d of domains) {
        const span = (usableSpan * Math.max(1, d.edgeVolume || d.nodeCount)) / totalWeight;
        const midAng = curAng + span / 2;
        arcInfo.set(d.sig, {
          ...d,
          a0: curAng,
          a1: curAng + span,
          midAng,
          color: categoryColor(d.category),
        });
        curAng += span + gapAng;
      }

      const ribbonsSvg = ribbons
        .map((rb, idx) => {
          const a = arcInfo.get(rb.sourceSig);
          const b = arcInfo.get(rb.targetSig);
          if (!a || !b) return '';
          if (!km.enabledAxes.has(rb.dominantAxis)) return '';
          const col = AXIS_COLORS[rb.dominantAxis] || '#94a3b8';
          const sw = Math.max(1.8, Math.min(12, 1.4 + Math.sqrt(rb.count) * 2.2));

          if (rb.sourceSig === rb.targetSig) {
            const p1 = polarToCartesian(cx, cy, rIn - 2, a.a0 + (a.a1 - a.a0) * 0.3);
            const p2 = polarToCartesian(cx, cy, rIn - 2, a.a0 + (a.a1 - a.a0) * 0.7);
            const ctrl = polarToCartesian(cx, cy, rIn * 0.55, a.midAng);
            return `<path class="km-chord-ribbon" data-ribbon-idx="${idx}" data-sigs="${escapeHtml(rb.sourceSig)}" d="M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q ${ctrl.x.toFixed(1)} ${ctrl.y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}" fill="none" stroke="${col}" stroke-opacity="0.45" stroke-width="${sw.toFixed(1)}" style="cursor:pointer;" />`;
          }
          const p1 = polarToCartesian(cx, cy, rIn - 2, a.midAng);
          const p2 = polarToCartesian(cx, cy, rIn - 2, b.midAng);
          return `<path class="km-chord-ribbon" data-ribbon-idx="${idx}" data-sigs="${escapeHtml(rb.sourceSig)},${escapeHtml(rb.targetSig)}" d="M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} Q ${cx} ${cy} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}" fill="none" stroke="${col}" stroke-opacity="0.52" stroke-width="${sw.toFixed(1)}" style="cursor:pointer;" />`;
        })
        .join('');

      const arcsSvg = Array.from(arcInfo.values())
        .map((arc) => {
          const dPath = describeAnnularSector(cx, cy, rIn, rOut, arc.a0, arc.a1);
          const lblPt = polarToCartesian(cx, cy, rOut + 14, arc.midAng);
          const anchor = Math.cos(arc.midAng) > 0.2 ? 'start' : Math.cos(arc.midAng) < -0.2 ? 'end' : 'middle';
          return `
          <g class="km-chord-arc" data-chord-sig="${escapeHtml(arc.sig)}" style="cursor:pointer;">
            <path d="${dPath}" fill="${arc.color}" fill-opacity="0.88" stroke="#06090f" stroke-width="1.2" />
            <text x="${lblPt.x.toFixed(1)}" y="${lblPt.y.toFixed(1)}" fill="#e2e8f0" font-size="10.5" font-weight="700" text-anchor="${anchor}" dominant-baseline="middle">${escapeHtml(arc.sig)} (${arc.nodeCount})</text>
          </g>
        `;
        })
        .join('');

      host.innerHTML = `
      <svg id="kmap-active-svg" viewBox="0 0 ${size} ${size}" style="width:100%; max-width:${size}px; max-height:100%; height:auto;">
        ${ribbonsSvg}
        ${arcsSvg}
      </svg>
    `;

      const highlightSig = (sig) => {
        host.querySelectorAll('.km-chord-ribbon').forEach((el) => {
          const sigs = (el.getAttribute('data-sigs') || '').split(',');
          el.setAttribute('stroke-opacity', !sig || sigs.includes(sig) ? '0.88' : '0.08');
        });
      };

      host.querySelectorAll('.km-chord-arc').forEach((el) => {
        const sig = el.getAttribute('data-chord-sig');
        el.addEventListener('mouseenter', (ev) => {
          highlightSig(sig);
          const arc = arcInfo.get(sig);
          const rect = document.getElementById('kmap-viewport')?.getBoundingClientRect();
          showTooltip(
            `<strong>${escapeHtml(sig)} — ${escapeHtml(arc?.label || '')}</strong><br><span class="muted">${arc?.nodeCount ?? 0} nodes • ${arc?.edgeVolume ?? 0} edge endpoints</span>`,
            rect ? ev.clientX - rect.left : 40,
            rect ? ev.clientY - rect.top : 40,
          );
        });
        el.addEventListener('mouseleave', () => {
          highlightSig(null);
          hideTooltip();
        });
        el.addEventListener('click', () => {
          km.selectedSig = sig;
          km.selectedRibbon = null;
          km.selectedNodeId = null;
          renderInspector();
        });
      });

      host.querySelectorAll('.km-chord-ribbon').forEach((el) => {
        const idx = Number(el.getAttribute('data-ribbon-idx'));
        const rb = ribbons[idx];
        if (!rb) return;
        el.addEventListener('mouseenter', (ev) => {
          host.querySelectorAll('.km-chord-ribbon').forEach((other) => {
            other.setAttribute('stroke-opacity', other === el ? '0.96' : '0.08');
          });
          const rect = document.getElementById('kmap-viewport')?.getBoundingClientRect();
          showTooltip(
            `<strong>${escapeHtml(rb.sourceSig)} ↔ ${escapeHtml(rb.targetSig)}</strong><br><span class="muted">${rb.count} link(s) • dominant axis: ${escapeHtml(rb.dominantAxis)}</span><br><span style="color:#fde68a;">Relations: ${escapeHtml((rb.sampleRelations || []).join(', '))}</span>`,
            rect ? ev.clientX - rect.left : 40,
            rect ? ev.clientY - rect.top : 40,
          );
        });
        el.addEventListener('mouseleave', () => {
          highlightSig(null);
          hideTooltip();
        });
        el.addEventListener('click', () => {
          km.selectedRibbon = rb;
          km.selectedSig = null;
          km.selectedNodeId = null;
          renderInspector();
        });
      });
    }

    // ── Lens 5: In-House Binary Space Partitioned (BSP) Cognitive Tiling ────────

    function computeLocalBspRects(items, width, height) {
      if (!items || items.length === 0) return [];
      const sorted = [...items].sort((a, b) => (b.salienceScore || 100) - (a.salienceScore || 100));
      const rects = [];
      const split = (slice, x, y, w, h, depth) => {
        if (slice.length === 0) return;
        if (slice.length === 1) {
          rects.push({ node: slice[0], x, y, w, h, depth });
          return;
        }
        let total = 0;
        for (const s of slice) total += Math.max(50, s.salienceScore || 100);
        const half = total / 2;
        let acc = 0;
        let idx = 1;
        for (let i = 0; i < slice.length - 1; i += 1) {
          acc += Math.max(50, slice[i].salienceScore || 100);
          idx = i + 1;
          if (acc >= half) break;
        }
        const left = slice.slice(0, idx);
        const right = slice.slice(idx);
        let leftSum = 0;
        for (const s of left) leftSum += Math.max(50, s.salienceScore || 100);
        const ratio = total > 0 ? Math.max(0.24, Math.min(0.76, leftSum / total)) : 0.5;
        if (w >= h) {
          const wL = w * ratio;
          split(left, x, y, wL, h, depth + 1);
          split(right, x + wL, y, w - wL, h, depth + 1);
        } else {
          const hT = h * ratio;
          split(left, x, y, w, hT, depth + 1);
          split(right, x, y + hT, w, h - hT, depth + 1);
        }
      };
      split(sorted, 0, 0, width, height, 0);
      return rects;
    }

    async function promoteOrDismissThesis(proposalId, action = 'promote') {
      const { observer, role } = getObs();
      const res = await fetch('/api/synthesis/promote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposalId, action, observer, role }),
      }).then((r) => r.json());
      if (res.state) window.OdinObservatory?.applyState?.(res.state, true);
      await fetchKnowledgeMap({ preservePositions: true });
      if (action === 'promote' && res.ok) {
        notifyToast('Emergent Thesis Promoted to Vault', 'ok', `${res.title} (${res.thesisNuid})`);
      } else if (action === 'dismiss') {
        notifyToast('Staged Thesis Dismissed', 'info', proposalId);
      }
    }

    function renderBspTilingLens() {
      const host = document.getElementById('kmap-svg-host');
      const viewport = document.getElementById('kmap-viewport');
      if (!host || !viewport) return;
      renderBreadcrumbs();
      renderLegend();

      const candidateNodes = km.filteredNodes
        .filter((n) => n.id !== 'ODIN-RUNE-ROOT-FE-SYD' && (!n.isStub || n.kind === 'frontier' || n.kind === 'thesis_preview'))
        .sort((a, b) => (b.salienceScore || 100) - (a.salienceScore || 100))
        .slice(0, 36);

      if (candidateNodes.length === 0) {
        host.innerHTML = '<div class="muted" style="padding:24px;">No active cognitive nodes match current filter for BSP Tiling.</div>';
        return;
      }

      const rect = viewport.getBoundingClientRect();
      const W = Math.max(540, rect.width - 20);
      const H = Math.max(420, rect.height - 20);
      const tiles = computeLocalBspRects(candidateNodes, W, H);
      const tileCenterById = new Map();
      for (const t of tiles) {
        tileCenterById.set(t.node.id, { cx: t.x + t.w / 2, cy: t.y + t.h / 2 });
      }

      const tilesHtml = tiles
        .map((t) => {
          const n = t.node;
          const col = ROLE_COLORS[n.epistemicRole] || colorForNode(n);
          const isSel = km.selectedNodeId === n.id;
          const isThesisPreview = n.kind === 'thesis_preview';
          const tagsHtml = (n.tags ?? [])
            .slice(0, 4)
            .map((tg) => `<span class="pill" style="font-size:9px; padding:0 5px; background:rgba(15,23,42,0.7);">${escapeHtml(tg)}</span>`)
            .join('');
          return `
          <div class="km-bsp-tile" data-bsp-node="${escapeHtml(n.id)}" style="position:absolute; left:${Math.round(t.x + 3)}px; top:${Math.round(t.y + 3)}px; width:${Math.max(40, Math.round(t.w - 6))}px; height:${Math.max(36, Math.round(t.h - 6))}px; border:1.5px solid ${isSel ? '#f8fafc' : col}; border-top:3.5px solid ${col}; border-radius:8px; background:${isThesisPreview ? 'rgba(16,185,129,0.13)' : 'rgba(15,23,42,0.86)'}; padding:7px 9px; overflow:hidden; display:flex; flex-direction:column; justify-content:space-between; cursor:pointer; box-sizing:border-box; transition:border-color 0.14s, transform 0.12s;">
            <div>
              <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; flex-wrap:wrap;">
                <span class="pill" style="font-size:9px; padding:1px 5px; border-color:${col}; color:${col};">${escapeHtml(n.roleShortLabel || n.epistemicRole || n.kind)}</span>
                <span class="pill gold" style="font-size:9px; padding:1px 5px;">${escapeHtml(n.sig)}</span>
              </div>
              <div style="font-weight:700; font-size:12.5px; color:#f8fafc; margin-top:4px; line-height:1.25; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(n.label)}</div>
              ${t.h >= 88 && n.summary ? `<div class="muted" style="font-size:10.5px; margin-top:3px; line-height:1.3; display:-webkit-box; -webkit-line-clamp:${t.h >= 150 ? 3 : 2}; -webkit-box-orient:vertical; overflow:hidden;">${escapeHtml(n.summary)}</div>` : ''}
            </div>
            <div>
              ${t.h >= 115 && n.muninnAnnotation ? `<div style="font-size:9.5px; color:#67e8f9; margin-bottom:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(n.muninnAnnotation)}</div>` : ''}
              ${t.h >= 100 && tagsHtml ? `<div style="display:flex; gap:3px; flex-wrap:wrap;">${tagsHtml}</div>` : ''}
              ${isThesisPreview && t.h >= 95 ? `<div class="row" style="gap:4px; margin-top:4px;"><button type="button" class="sm emerald" style="font-size:9.5px; padding:1px 6px;" data-km-promote-thesis="${escapeHtml(n.thesisProposalId || n.id)}">✓ Solidify to Vault</button><button type="button" class="sm crimson" style="font-size:9.5px; padding:1px 6px;" data-km-dismiss-thesis="${escapeHtml(n.thesisProposalId || n.id)}">✖</button></div>` : ''}
            </div>
          </div>
        `;
        })
        .join('');

      host.innerHTML = `
      <div style="position:relative; width:${Math.round(W)}px; height:${Math.round(H)}px; margin:8px auto;">
        ${tilesHtml}
        <svg id="km-bsp-beams" width="${Math.round(W)}" height="${Math.round(H)}" style="position:absolute; inset:0; pointer-events:none; z-index:4;"></svg>
      </div>
    `;

      const drawHoverBeams = (focusId) => {
        const svg = document.getElementById('km-bsp-beams');
        if (!svg) return;
        if (!focusId || !tileCenterById.has(focusId)) {
          svg.innerHTML = '';
          return;
        }
        const c0 = tileCenterById.get(focusId);
        const beamLines = [];
        for (const e of km.filteredEdges) {
          if (e.source !== focusId && e.target !== focusId) continue;
          const otherId = e.source === focusId ? e.target : e.source;
          const c1 = tileCenterById.get(otherId);
          if (!c1) continue;
          const isTension = e.kind === 'dialectical_tension' || e.relation === 'dialectical_contrast' || e.relation === 'contrasts_with';
          const isSynth = e.kind === 'synthesis_bridge' || e.relation === 'synthesizes';
          const stroke = isTension ? '#f43f5e' : isSynth ? '#34d399' : '#22d3ee';
          const dash = isTension ? 'stroke-dasharray="5,4"' : isSynth ? 'stroke-dasharray="2,2"' : '';
          const mx = (c0.cx + c1.cx) / 2;
          const my = (c0.cy + c1.cy) / 2;
          beamLines.push(
            `<line x1="${c0.cx}" y1="${c0.cy}" x2="${c1.cx}" y2="${c1.cy}" stroke="${stroke}" stroke-width="2.2" stroke-opacity="0.88" ${dash} />`,
            `<rect x="${mx - 38}" y="${my - 9}" width="76" height="16" rx="4" fill="rgba(2,6,23,0.88)" stroke="${stroke}" stroke-width="1" />`,
            `<text x="${mx}" y="${my + 3}" text-anchor="middle" fill="#f8fafc" font-size="9.5" font-family="monospace">${escapeHtml(String(e.relation || e.axis).slice(0, 14))}</text>`,
          );
        }
        svg.innerHTML = beamLines.join('');
      };

      if (km.selectedNodeId) drawHoverBeams(km.selectedNodeId);

      host.querySelectorAll('[data-bsp-node]').forEach((tile) => {
        const id = tile.getAttribute('data-bsp-node');
        tile.addEventListener('mouseenter', () => drawHoverBeams(id));
        tile.addEventListener('mouseleave', () => drawHoverBeams(km.selectedNodeId));
        tile.addEventListener('click', (ev) => {
          if (ev.target.closest('button')) return;
          km.selectedNodeId = id;
          km.selectedSig = null;
          km.selectedRibbon = null;
          renderInspector();
          renderBspTilingLens();
        });
      });

      host.querySelectorAll('[data-km-promote-thesis]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          promoteOrDismissThesis(btn.getAttribute('data-km-promote-thesis'), 'promote');
        });
      });
      host.querySelectorAll('[data-km-dismiss-thesis]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          promoteOrDismissThesis(btn.getAttribute('data-km-dismiss-thesis'), 'dismiss');
        });
      });
    }

    // ── Lens 6: In-House Epistemic Kanban (7 Odin Cognitive Pillars) ────────────

    function renderEpistemicKanbanLens() {
      const host = document.getElementById('kmap-svg-host');
      if (!host) return;
      renderBreadcrumbs();
      renderLegend();

      const columns = [
        { role: 'emergent_thesis', label: 'Emergent Theses', axis: 'semantic', color: ROLE_COLORS.emergent_thesis },
        { role: 'dialectical_tension', label: 'Dialectical Tensions', axis: 'epistemic', color: ROLE_COLORS.dialectical_tension },
        { role: 'axiom_concept', label: 'Axioms & @CONCEPT', axis: 'taxonomic', color: ROLE_COLORS.axiom_concept },
        { role: 'empirical_claim', label: 'Empirical Claims', axis: 'epistemic', color: ROLE_COLORS.empirical_claim },
        { role: 'causal_mechanism', label: 'Causal Mechanisms', axis: 'causal', color: ROLE_COLORS.causal_mechanism },
        { role: 'action_plan', label: 'Thinking Trees & Plans', axis: 'causal', color: ROLE_COLORS.action_plan },
        { role: 'epistemic_question', label: 'Epistemic [TBD] Frontier', axis: 'epistemic', color: ROLE_COLORS.epistemic_question },
      ];

      const activeNodes = km.filteredNodes.filter((n) => n.id !== 'ODIN-RUNE-ROOT-FE-SYD');

      host.innerHTML = `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(215px, 1fr)); gap:10px; padding:12px; width:100%; height:100%; overflow:auto; box-sizing:border-box; align-items:start;">
        ${columns
          .map((col) => {
            const colItems = activeNodes
              .filter((n) => (n.epistemicRole || 'empirical_claim') === col.role)
              .sort((a, b) => (b.salienceScore || 100) - (a.salienceScore || 100))
              .slice(0, 24);
            return `
              <div class="panel-card" style="border-top:3px solid ${col.color}; padding:9px; display:flex; flex-direction:column; gap:7px; min-height:180px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                  <strong style="font-size:12px; color:${col.color};">${escapeHtml(col.label)}</strong>
                  <span class="pill" style="font-size:9.5px;">${colItems.length}</span>
                </div>
                <div style="display:flex; flex-direction:column; gap:6px;">
                  ${colItems.length === 0
                ? `<div class="muted" style="font-size:10.5px; padding:8px 0;">No nodes in this pillar.</div>`
                : colItems
                  .map((n) => {
                    const isSel = km.selectedNodeId === n.id;
                    const isThesisPreview = n.kind === 'thesis_preview';
                    return `
                              <div class="telemetry-block" data-kanban-node="${escapeHtml(n.id)}" style="padding:7px 8px; cursor:pointer; border:1px solid ${isSel ? '#f8fafc' : 'rgba(148,163,184,0.18)'}; background:${isThesisPreview ? 'rgba(16,185,129,0.12)' : 'rgba(15,23,42,0.65)'};">
                                <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
                                  <strong style="font-size:11.5px; color:#f8fafc;">${escapeHtml(n.label)}</strong>
                                  <span class="pill gold" style="font-size:9px; padding:0 5px;">${escapeHtml(n.sig)}</span>
                                </div>
                                ${n.summary ? `<div class="muted" style="font-size:10.5px; margin-top:3px; line-height:1.3;">${escapeHtml(n.summary.slice(0, 110))}</div>` : ''}
                                ${n.muninnAnnotation ? `<div style="font-size:9.5px; color:#67e8f9; margin-top:3px;">${escapeHtml(n.muninnAnnotation)}</div>` : ''}
                                ${n.tags?.length
                        ? `<div style="display:flex; gap:3px; flex-wrap:wrap; margin-top:4px;">${n.tags
                          .slice(0, 4)
                          .map((t) => `<span class="pill" style="font-size:8.5px; padding:0 4px;">${escapeHtml(t)}</span>`)
                          .join('')}</div>`
                        : ''
                      }
                                ${isThesisPreview
                        ? `<div class="row" style="gap:4px; margin-top:5px;">
                                        <button type="button" class="sm emerald" style="font-size:9.5px; padding:1px 6px;" data-km-promote-thesis="${escapeHtml(n.thesisProposalId || n.id)}">✓ Solidify Card</button>
                                        <button type="button" class="sm crimson" style="font-size:9.5px; padding:1px 6px;" data-km-dismiss-thesis="${escapeHtml(n.thesisProposalId || n.id)}">Dismiss</button>
                                      </div>`
                        : ''
                      }
                              </div>
                            `;
                  })
                  .join('')
              }
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

      host.querySelectorAll('[data-kanban-node]').forEach((cardEl) => {
        cardEl.addEventListener('click', (ev) => {
          if (ev.target.closest('button')) return;
          km.selectedNodeId = cardEl.getAttribute('data-kanban-node');
          km.selectedSig = null;
          km.selectedRibbon = null;
          renderInspector();
          renderEpistemicKanbanLens();
        });
      });

      host.querySelectorAll('[data-km-promote-thesis]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          promoteOrDismissThesis(btn.getAttribute('data-km-promote-thesis'), 'promote');
        });
      });
      host.querySelectorAll('[data-km-dismiss-thesis]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          promoteOrDismissThesis(btn.getAttribute('data-km-dismiss-thesis'), 'dismiss');
        });
      });
    }

    // ── Inspector Rail Renderer ─────────────────────────────────────────────────

    function renderInspector() {
      const box = document.getElementById('kmap-inspector');
      if (!box) return;

      if (km.selectedNodeId && km.nodesById.has(km.selectedNodeId)) {
        const n = km.nodesById.get(km.selectedNodeId);
        const neighbors = (km.adjMap.get(n.id) ?? []).slice(0, 32);
        const covCol = colorForCompleteness(n.completenessPct);

        box.innerHTML = `
        <div class="panel-card">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <div>
              <div class="panel-title" style="font-size:14.5px;">${escapeHtml(n.label)}</div>
              <div class="muted" style="font-size:10.5px; font-family:var(--mono);">${escapeHtml(n.id)}</div>
            </div>
            <button id="km-insp-deselect" class="sm" type="button">Overview</button>
          </div>
          <div class="whisper-meta-chips">
            <span class="pill gold">${escapeHtml(n.sig)} • ${escapeHtml(n.sigLabel)}</span>
            <span class="pill cyan">${escapeHtml(n.kind)}</span>
            ${n.isProvisional ? `<span class="pill gold" style="border-color:#f59e0b; color:#fbbf24;">provisional (${Number(n.provisionalScore ?? 1)}/3)</span>` : ''}
            ${n.roleLabel ? `<span class="pill emerald">${escapeHtml(n.roleLabel)}</span>` : ''}
            ${n.pos ? `<span class="pill">${escapeHtml(n.pos)}</span>` : ''}
            <span class="pill ${n.boundaryState === 'sealed' ? 'crimson' : 'safe'}">${escapeHtml(n.boundaryState)}</span>
          </div>
          ${n.muninnAnnotation ? `<div style="font-size:11px; color:#67e8f9;">${escapeHtml(n.muninnAnnotation)}</div>` : ''}
          ${n.summary ? `<div style="font-size:12px; color:#e2e8f0; line-height:1.45;">${escapeHtml(n.summary)}</div>` : ''}
          ${n.kind === 'thesis_preview'
            ? `<div class="row" style="gap:6px; margin-top:4px;">
                  <button id="km-insp-promote-thesis" class="emerald sm" type="button" style="flex:1;">✓ Solidify Thesis → Vault Card</button>
                  <button id="km-insp-dismiss-thesis" class="crimson sm" type="button">Dismiss</button>
                </div>`
            : ''
          }
          <div>
            <div style="display:flex; justify-content:space-between; font-size:10.5px; margin-bottom:3px;">
              <span class="muted">Template Coverage (${escapeHtml(n.templateId || 'none')})</span>
              <strong style="color:${covCol};">${n.populatedFields}/${n.totalTemplateFields} (${n.completenessPct}%)</strong>
            </div>
            <div class="kmap-progress"><div class="kmap-progress-fill" style="width:${n.completenessPct}%; background:${covCol};"></div></div>
          </div>
          ${n.tags?.length ? `<div class="muted" style="font-size:10.5px;">Tags: ${escapeHtml(n.tags.join(', '))}</div>` : ''}
          <div class="btn-grid">
            <button id="km-btn-path-a" class="sm cyan" type="button">Set Path Start</button>
            <button id="km-btn-path-b" class="sm gold" type="button">Set Path Target</button>
            <button id="km-btn-ego" class="sm ${km.egoOnly ? 'emerald' : ''}" type="button">${km.egoOnly ? 'Show Full Graph' : 'Focus 2-Hop Ego'}</button>
            <button id="km-btn-fly" class="sm" type="button">Center Camera</button>
          </div>
          <div style="display:flex; flex-direction:column; gap:6px; margin-top:4px;">
            ${n.nuid ? `<button id="km-btn-open-wb" class="teal sm" type="button">Open Card in Box &amp; Lid Workbench →</button>` : ''}
            ${n.nuid ? `<button id="km-btn-scan-sig" class="gold sm" type="button">Scan Missing SIG Questions →</button>` : ''}
            ${n.synsetId ? `<button id="km-btn-open-ygg" class="primary sm" type="button">Inspect Synset in Yggdrasil →</button>` : ''}
          </div>
        </div>

        ${n.whisperSummaries?.length
            ? `
        <div class="panel-card">
          <div class="panel-header">
            <span class="panel-title">Open Whispers (${n.whisperCount})</span>
            <button id="km-btn-open-whispers" class="sm gold" type="button">Open Queue →</button>
          </div>
          ${n.whisperSummaries
              .map(
                (ws) => `
            <div class="telemetry-block" style="padding:7px 9px;">
              <div style="font-size:10.5px; font-weight:700; color:#fde68a;">${escapeHtml(ws.field || ws.kind)} ${ws.staged ? '• STAGED' : ''}</div>
              <div class="muted" style="font-size:10.5px;">${escapeHtml(ws.question)}</div>
            </div>`,
              )
              .join('')}
        </div>`
            : ''
          }

        <div class="panel-card">
          <div class="panel-header">
            <span class="panel-title">Connected Neighbors (${neighbors.length})</span>
          </div>
          <div style="display:flex; flex-direction:column; gap:5px;">
            ${neighbors.length === 0
            ? '<div class="muted" style="font-size:11px;">No visible edges under active axis filters.</div>'
            : neighbors
              .map((nb) => {
                const target = km.nodesById.get(nb.neighborId);
                if (!target) return '';
                const arrow = nb.dir === 'out' ? '→' : '←';
                return `
                    <button type="button" class="kmap-neighbor-btn" data-km-jump="${escapeHtml(target.id)}">
                      <span><strong style="color:#f8fafc;">${arrow} ${escapeHtml(target.label)}</strong> <span class="muted" style="font-family:var(--mono); font-size:10px;">[${escapeHtml(nb.edge.relation)}]</span></span>
                      <span class="pill" style="padding:0 5px; font-size:9.5px;">${escapeHtml(target.sig)}</span>
                    </button>`;
              })
              .join('')
          }
          </div>
        </div>
      `;

        document.getElementById('km-insp-deselect')?.addEventListener('click', () => {
          const wasEgo = km.egoOnly;
          resetToOverview({ clearFilters: false, switchToConstellation: false, refit: wasEgo });
        });
        document.getElementById('km-insp-promote-thesis')?.addEventListener('click', () => {
          promoteOrDismissThesis(n.thesisProposalId || n.id, 'promote');
        });
        document.getElementById('km-insp-dismiss-thesis')?.addEventListener('click', () => {
          promoteOrDismissThesis(n.thesisProposalId || n.id, 'dismiss');
        });
        document.getElementById('km-btn-path-a')?.addEventListener('click', () => {
          km.pathStartId = n.id;
          recomputeShortestPath();
          renderActiveLens();
        });
        document.getElementById('km-btn-path-b')?.addEventListener('click', () => {
          km.pathEndId = n.id;
          recomputeShortestPath();
          renderActiveLens();
        });
        document.getElementById('km-btn-ego')?.addEventListener('click', () => {
          km.egoOnly = !km.egoOnly;
          applyFiltersAndPaths();
          updateHudKpis();
          renderInspector();
          renderActiveLens();
        });
        document.getElementById('km-btn-fly')?.addEventListener('click', () => {
          setLens('constellation');
          const simN = km.simNodeById.get(n.id);
          centerOnNode(simN);
          renderConstellationNow();
        });
        document.getElementById('km-btn-open-wb')?.addEventListener('click', () => {
          window.OdinObservatory?.openCardInWorkbench?.(n.nuid);
        });
        document.getElementById('km-btn-open-ygg')?.addEventListener('click', () => {
          window.OdinObservatory?.switchWorkspace?.('yggdrasil');
          window.OdinObservatory?.switchYggSubtab?.('lexicon');
          window.OdinObservatory?.inspectLexiconConcept?.(n.synsetId);
        });
        document.getElementById('km-btn-open-whispers')?.addEventListener('click', () => {
          window.OdinObservatory?.switchWorkspace?.('yggdrasil');
          window.OdinObservatory?.switchYggSubtab?.('whispers');
        });
        document.getElementById('km-btn-scan-sig')?.addEventListener('click', async () => {
          const { observer, role } = getObs();
          const r = await fetch('/api/whispers/scan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              targetNuid: n.nuid,
              sources: ['missing_sig_fields', 'unlinked_mentions'],
              maxPerCard: 6,
              observer,
              role,
            }),
          }).then((x) => x.json());
          if (r.state) window.OdinObservatory?.applyState?.(r.state);
          await fetchKnowledgeMap();
          notifyToast('Scanned SIG Questions', 'ok', `${r.addedCount ?? 0} new whisper(s) raised for ${n.label}.`);
        });
        box.querySelectorAll('[data-km-jump]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const jId = btn.getAttribute('data-km-jump');
            jumpToNode(jId, { forceConstellation: false });
          });
        });
        return;
      }

      if (km.selectedSig) {
        const bucket = (km.data?.sigAtlas ?? []).find((b) => b.sig === km.selectedSig);
        if (bucket) {
          box.innerHTML = `
          <div class="panel-card">
            <div class="panel-header">
              <span class="panel-title">${escapeHtml(bucket.sig)} — ${escapeHtml(bucket.label)}</span>
              <button id="km-sig-close" class="sm" type="button">Overview</button>
            </div>
            <div class="muted" style="font-size:11px;">${escapeHtml(bucket.category)} • Avg Coverage ${bucket.avgCompletenessPct}%</div>
            <button id="km-sig-filter-constellation" class="teal sm" type="button">View "${escapeHtml(bucket.sig)}" in Constellation →</button>
            <div style="display:flex; flex-direction:column; gap:5px; margin-top:6px;">
              ${bucket.items
              .map(
                (it) => `
                <button type="button" class="kmap-neighbor-btn" data-km-jump="${escapeHtml(it.id)}">
                  <span><strong>${escapeHtml(it.label)}</strong> <span class="muted">(${escapeHtml(it.kind)})</span></span>
                  <span class="pill ${it.whisperCount > 0 ? 'whisper-active' : 'safe'}" style="padding:0 5px; font-size:9.5px;">${it.whisperCount > 0 ? `${it.whisperCount} Qs` : `${it.completenessPct}%`}</span>
                </button>`,
              )
              .join('')}
            </div>
          </div>
        `;
          document.getElementById('km-sig-close')?.addEventListener('click', () => {
            const wasFilteredToBucket = km.sigFilter === bucket.sig;
            resetToOverview({
              clearFilters: wasFilteredToBucket,
              switchToConstellation: false,
              refit: wasFilteredToBucket,
            });
          });
          document.getElementById('km-sig-filter-constellation')?.addEventListener('click', () => {
            km.sigFilter = bucket.sig;
            const sel = document.getElementById('kmap-sig-filter');
            if (sel) sel.value = bucket.sig;
            setLens('constellation');
            km.needsFit = true;
            applyFiltersAndPaths();
            updateHudKpis();
            renderInspector();
            renderConstellationNow();
          });
          box.querySelectorAll('[data-km-jump]').forEach((btn) => {
            btn.addEventListener('click', () => {
              jumpToNode(btn.getAttribute('data-km-jump'), { forceConstellation: true });
            });
          });
          return;
        }
      }

      if (km.selectedRibbon) {
        const rb = km.selectedRibbon;
        const matchingEdges = (km.data?.edges ?? [])
          .filter((e) => {
            const sSig = km.nodesById.get(e.source)?.sig;
            const tSig = km.nodesById.get(e.target)?.sig;
            return (
              (sSig === rb.sourceSig && tSig === rb.targetSig) ||
              (sSig === rb.targetSig && tSig === rb.sourceSig)
            );
          })
          .slice(0, 25);
        box.innerHTML = `
        <div class="panel-card">
          <div class="panel-header">
            <span class="panel-title">${escapeHtml(rb.sourceSig)} ↔ ${escapeHtml(rb.targetSig)}</span>
            <button id="km-rb-close" class="sm" type="button">Overview</button>
          </div>
          <div class="muted" style="font-size:11px;">${rb.count} cross-domain connection(s) • Dominant Axis: <strong>${escapeHtml(rb.dominantAxis)}</strong></div>
          <div style="display:flex; flex-direction:column; gap:5px; margin-top:4px;">
            ${matchingEdges
            .map((e) => {
              const s = km.nodesById.get(e.source);
              const t = km.nodesById.get(e.target);
              return `
                <button type="button" class="kmap-neighbor-btn" data-km-jump="${escapeHtml(e.source)}">
                  <span><strong>${escapeHtml(s?.label || e.source)}</strong> <code>${escapeHtml(e.relation)}</code> <strong>${escapeHtml(t?.label || e.target)}</strong></span>
                  <span class="pill" style="padding:0 5px; font-size:9.5px;">${escapeHtml(e.axis)}</span>
                </button>`;
            })
            .join('')}
          </div>
        </div>
      `;
        document.getElementById('km-rb-close')?.addEventListener('click', () => {
          resetToOverview({ clearFilters: false, switchToConstellation: false, refit: false });
        });
        box.querySelectorAll('[data-km-jump]').forEach((btn) => {
          btn.addEventListener('click', () => {
            jumpToNode(btn.getAttribute('data-km-jump'), { forceConstellation: true });
          });
        });
        return;
      }

      // Default Overview Inspector
      const hubs = km.simNodes.slice().sort((a, b) => b.degree - a.degree).slice(0, 8);
      const hotspots = km.simNodes.filter((n) => n.whisperCount > 0 || n.isStub).slice(0, 8);
      const sum = km.data?.summary ?? {};
      const hasNarrowedFilters =
        km.sigFilter !== 'ALL' || Boolean(km.search.trim()) || km.egoOnly || km.enabledAxes.size < 6;
      box.innerHTML = `
      <div class="panel-card">
        <div class="panel-title">Knowledge Map Overview</div>
        <div class="muted" style="font-size:11px;">
          Lens: <strong>${escapeHtml(km.lens)}</strong> • Observer: <code>${escapeHtml(sum.observer || 'creator:odin')}</code> • Avg degree: <strong>${sum.avgDegree ?? 0}</strong>
        </div>
        <div class="muted" style="font-size:11px;">
          Click any node, sunburst wedge, SIG tile, or chord ribbon to inspect relationships, edit cards in Workbench, or trace Huginn shortest paths.
        </div>
        ${km.lens !== 'constellation' || hasNarrowedFilters
          ? `<div style="display:flex; flex-direction:column; gap:5px; margin-top:4px;">
                ${km.lens !== 'constellation' ? '<button id="km-ov-main" class="teal sm" type="button">← Return to Main Constellation</button>' : ''}
                ${hasNarrowedFilters ? '<button id="km-ov-reset" class="gold sm" type="button">Reset Filters &amp; Fit Full Map</button>' : ''}
              </div>`
          : ''
        }
      </div>

      <div class="panel-card">
        <div class="panel-title">Top Knowledge Hubs</div>
        <div style="display:flex; flex-direction:column; gap:5px;">
          ${hubs
          .map(
            (n) => `
            <button type="button" class="kmap-neighbor-btn" data-km-jump="${escapeHtml(n.id)}">
              <span><strong>${escapeHtml(n.label)}</strong> <span class="muted">(${escapeHtml(n.kind)})</span></span>
              <span class="pill cyan" style="padding:0 5px; font-size:9.5px;">deg ${n.degree}</span>
            </button>`,
          )
          .join('')}
        </div>
      </div>

      <div class="panel-card">
        <div class="panel-title">Epistemic Frontier Hotspots</div>
        <div style="display:flex; flex-direction:column; gap:5px;">
          ${hotspots.length === 0
          ? '<div class="muted" style="font-size:11px;">No active gaps or stubs in current view.</div>'
          : hotspots
            .map(
              (n) => `
                <button type="button" class="kmap-neighbor-btn" data-km-jump="${escapeHtml(n.id)}">
                  <span><strong>${escapeHtml(n.label)}</strong></span>
                  <span class="pill whisper-active" style="padding:0 5px; font-size:9.5px;">${n.whisperCount ? `${n.whisperCount} Q` : 'stub'}</span>
                </button>`,
            )
            .join('')
        }
        </div>
      </div>
    `;
      document.getElementById('km-ov-main')?.addEventListener('click', () => {
        setLens('constellation');
      });
      document.getElementById('km-ov-reset')?.addEventListener('click', () => {
        resetToOverview({ clearFilters: true, switchToConstellation: km.lens !== 'constellation', refit: true });
      });
      box.querySelectorAll('[data-km-jump]').forEach((btn) => {
        btn.addEventListener('click', () => {
          jumpToNode(btn.getAttribute('data-km-jump'), { forceConstellation: true });
        });
      });
    }

    // ── Lens Switching & DOM Event Binding ──────────────────────────────────────

    function resetToOverview({ clearFilters = false, switchToConstellation = false, refit = true } = {}) {
      km.selectedNodeId = null;
      km.selectedSig = null;
      km.selectedRibbon = null;
      km.hoveredNodeId = null;
      km.hoveredSwarmId = null;
      km.expandedSwarmIds.clear();
      km.egoOnly = false;
      km.draggingNode = null;
      km.panning = false;
      hideTooltip();

      if (clearFilters) {
        km.sigFilter = 'ALL';
        const sigSel = document.getElementById('kmap-sig-filter');
        if (sigSel) sigSel.value = 'ALL';
        km.search = '';
        const searchInp = document.getElementById('kmap-search');
        if (searchInp) searchInp.value = '';
        km.sunburstTrail = [];
        if (km.enabledAxes.size === 0) {
          km.enabledAxes = new Set(['taxonomic', 'compositional', 'causal', 'spatial', 'scope', 'associative']);
          document.querySelectorAll('[data-kmap-axis]').forEach((chip) => chip.classList.add('active'));
        }
      }

      applyFiltersAndPaths();
      if (switchToConstellation && km.lens !== 'constellation') {
        stopAnimationLoop();
        km.lens = 'constellation';
        document.querySelectorAll('[data-kmap-lens]').forEach((btn) => {
          btn.classList.toggle('active', btn.getAttribute('data-kmap-lens') === 'constellation');
        });
      }
      if (refit) km.needsFit = true;

      updateHudKpis();
      renderInspector();
      renderActiveLens();
      if (km.lens === 'constellation') {
        requestAnimationFrame(() => {
          if (km.needsFit) fitToScreen();
          renderConstellationNow();
        });
      }
    }

    function jumpToNode(nodeId, { forceConstellation = false } = {}) {
      if (!nodeId || !km.nodesById.has(nodeId)) return;
      km.selectedSig = null;
      km.selectedRibbon = null;
      km.selectedNodeId = nodeId;

      if (!km.filteredNodeSet.has(nodeId)) {
        const node = km.nodesById.get(nodeId);
        if (km.sigFilter !== 'ALL' && node && node.sig !== km.sigFilter) {
          km.sigFilter = 'ALL';
          const sigSel = document.getElementById('kmap-sig-filter');
          if (sigSel) sigSel.value = 'ALL';
        }
        if (km.search.trim()) {
          km.search = '';
          const searchInp = document.getElementById('kmap-search');
          if (searchInp) searchInp.value = '';
        }
        if (km.egoOnly) {
          km.egoOnly = false;
        }
        applyFiltersAndPaths();
        updateHudKpis();
      }

      if (forceConstellation && km.lens !== 'constellation') {
        setLens('constellation');
      }
      const sn = km.simNodeById.get(nodeId);
      if (sn?.swarmId) km.expandedSwarmIds.add(sn.swarmId);
      if (sn && km.lens === 'constellation') {
        centerOnNode(sn);
      }
      renderInspector();
      renderActiveLens();
    }

    function renderActiveLens() {
      const canvas = document.getElementById('kmap-canvas');
      const host = document.getElementById('kmap-svg-host');
      if (!canvas || !host) return;

      const synthStatus = document.getElementById('kmap-synth-status');
      if (synthStatus && km.data) {
        const stCnt = km.data.stagedTheses?.length ?? 0;
        const clCnt = km.data.synthesisClusters?.length ?? 0;
        const modeLbl = (km.data.passiveSynthesisMode || 'manual').toUpperCase();
        synthStatus.textContent = `${modeLbl} • ${stCnt} staged thesis · ${clCnt} resonant cluster(s)`;
      }
      const synthModeSel = document.getElementById('kmap-synth-mode');
      if (synthModeSel && km.data?.passiveSynthesisMode) {
        synthModeSel.value = km.data.passiveSynthesisMode;
      }

      if (km.lens === 'constellation') {
        canvas.style.display = 'block';
        host.style.display = 'none';
        renderConstellationNow();
      } else {
        canvas.style.display = 'none';
        host.style.display = km.lens === 'atlas' || km.lens === 'tiling' || km.lens === 'kanban' ? 'block' : 'flex';
        if (km.lens === 'sunburst') renderSunburst();
        else if (km.lens === 'atlas') renderSigAtlas();
        else if (km.lens === 'chord') renderChordDiagram();
        else if (km.lens === 'tiling') renderBspTilingLens();
        else if (km.lens === 'kanban') renderEpistemicKanbanLens();
      }
    }

    function setLens(nextLens) {
      stopAnimationLoop();
      km.draggingNode = null;
      km.panning = false;
      km.lens = ['constellation', 'sunburst', 'atlas', 'chord', 'tiling', 'kanban'].includes(nextLens)
        ? nextLens
        : 'constellation';
      document.querySelectorAll('[data-kmap-lens]').forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-kmap-lens') === km.lens);
      });
      hideTooltip();
      updateHudKpis();
      renderInspector();
      renderActiveLens();
      if (km.lens === 'constellation') {
        requestAnimationFrame(() => {
          if (km.needsFit) fitToScreen();
          renderConstellationNow();
        });
      }
    }

    function exportPng() {
      if (km.lens === 'constellation') {
        const canvas = document.getElementById('kmap-canvas');
        if (!canvas) return;
        const a = document.createElement('a');
        a.download = `odin-knowledge-constellation-${Date.now()}.png`;
        a.href = canvas.toDataURL('image/png');
        a.click();
        return;
      }
      const svg = document.getElementById('kmap-active-svg');
      if (!svg) {
        notifyToast('Export JSON instead', 'info', 'SIG Atlas exports cleanest as JSON.');
        return;
      }
      const xml = new XMLSerializer().serializeToString(svg);
      const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width || 900;
        c.height = img.height || 900;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#07090e';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        const a = document.createElement('a');
        a.download = `odin-knowledge-${km.lens}-${Date.now()}.png`;
        a.href = c.toDataURL('image/png');
        a.click();
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        const a = document.createElement('a');
        a.download = `odin-knowledge-${km.lens}-${Date.now()}.svg`;
        a.href = URL.createObjectURL(svgBlob);
        a.click();
      };
      img.src = url;
    }

    function exportJson() {
      if (!km.data) return;
      const blob = new Blob([JSON.stringify(km.data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.download = `odin-knowledge-map-${km.scope}-${Date.now()}.json`;
      a.href = URL.createObjectURL(blob);
      a.click();
    }

    function bindCanvasInteraction() {
      const canvas = document.getElementById('kmap-canvas');
      if (!canvas) return;

      canvas.addEventListener('mousedown', (ev) => {
        km.cameraTarget = null;
        const pt = screenToWorld(ev.clientX, ev.clientY, canvas);
        if (
          km.minimapRect &&
          pt.sx >= km.minimapRect.x &&
          pt.sx <= km.minimapRect.x + km.minimapRect.size &&
          pt.sy >= km.minimapRect.y &&
          pt.sy <= km.minimapRect.y + km.minimapRect.size
        ) {
          const wx = (pt.sx - km.minimapRect.cx) / km.minimapRect.scaleR;
          const wy = (pt.sy - km.minimapRect.cy) / km.minimapRect.scaleR;
          km.cameraTarget = { x: wx, y: wy, zoom: Math.max(km.camera.zoom, 0.72) };
          startAnimationLoop();
          return;
        }
        km.pointerDownPos = { x: ev.clientX, y: ev.clientY };
        km.lastPointerPos = { x: ev.clientX, y: ev.clientY };
        km.pointerMoved = false;
        const hit = findNodeAtWorldPos(pt.x, pt.y);
        if (hit) {
          km.draggingNode = hit;
          km.alpha = Math.max(km.alpha, 0.28);
          startAnimationLoop();
        } else {
          km.panning = true;
        }
      });

      window.addEventListener('mousemove', (ev) => {
        if (km.lens !== 'constellation') return;
        if (km.draggingNode) {
          const dx = ev.clientX - km.lastPointerPos.x;
          const dy = ev.clientY - km.lastPointerPos.y;
          if (Math.hypot(ev.clientX - km.pointerDownPos.x, ev.clientY - km.pointerDownPos.y) > 4) {
            km.pointerMoved = true;
          }
          km.draggingNode.x += dx / km.camera.zoom;
          km.draggingNode.y += dy / km.camera.zoom;
          km.lastPointerPos = { x: ev.clientX, y: ev.clientY };
          km.alpha = Math.max(km.alpha, 0.16);
          startAnimationLoop();
          return;
        }
        if (km.panning) {
          const dx = ev.clientX - km.lastPointerPos.x;
          const dy = ev.clientY - km.lastPointerPos.y;
          if (Math.hypot(ev.clientX - km.pointerDownPos.x, ev.clientY - km.pointerDownPos.y) > 4) {
            km.pointerMoved = true;
          }
          km.camera.x -= dx / km.camera.zoom;
          km.camera.y -= dy / km.camera.zoom;
          km.lastPointerPos = { x: ev.clientX, y: ev.clientY };
          drawConstellationFrame(performance.now());
          return;
        }
      });

      canvas.addEventListener('mousemove', (ev) => {
        if (km.draggingNode || km.panning) {
          hideTooltip();
          return;
        }
        const pt = screenToWorld(ev.clientX, ev.clientY, canvas);
        const hit = findNodeAtWorldPos(pt.x, pt.y);
        const hitSwarm = !hit ? findSwarmAtWorldPos(pt.x, pt.y) : null;
        const nextId = hit?.id ?? null;
        const nextSwarmId = hitSwarm?.id ?? null;
        if (nextId !== km.hoveredNodeId || nextSwarmId !== km.hoveredSwarmId) {
          km.hoveredNodeId = nextId;
          km.hoveredSwarmId = nextSwarmId;
          canvas.style.cursor = hit || hitSwarm ? 'pointer' : 'grab';
          renderConstellationNow();
        }
        if (hit) {
          showTooltip(nodeTooltipHtml(hit), pt.sx, pt.sy);
        } else if (hitSwarm) {
          showTooltip(
            `<strong>${escapeHtml(hitSwarm.label)}</strong> <span class="pill" style="padding:0 4px;font-size:9.5px;">Swarm</span><br><span class="muted">${hitSwarm.visibleCount} nodes (${hitSwarm.connected} linked) • Click to zoom &amp; expand</span>`,
            pt.sx,
            pt.sy,
          );
        } else {
          hideTooltip();
        }
      });

      canvas.addEventListener('mouseleave', () => {
        if (km.hoveredNodeId !== null || km.hoveredSwarmId !== null) {
          km.hoveredNodeId = null;
          km.hoveredSwarmId = null;
          renderConstellationNow();
        }
        hideTooltip();
      });

      window.addEventListener('mouseup', (ev) => {
        const wasDrag = km.draggingNode;
        const wasPan = km.panning;
        km.draggingNode = null;
        km.panning = false;
        if ((wasDrag || wasPan) && !km.pointerMoved && ev.target === canvas) {
          const pt = screenToWorld(ev.clientX, ev.clientY, canvas);
          const hit = findNodeAtWorldPos(pt.x, pt.y);
          if (hit) {
            km.selectedNodeId = hit.id;
            km.selectedSig = null;
            km.selectedRibbon = null;
            renderInspector();
            renderConstellationNow();
            return;
          }
          const hitSwarm = findSwarmAtWorldPos(pt.x, pt.y);
          if (hitSwarm) {
            km.expandedSwarmIds.add(hitSwarm.id);
            km.camera.x = hitSwarm.cx;
            km.camera.y = hitSwarm.cy;
            km.camera.zoom = Math.max(km.camera.zoom, 0.92);
            km.hoveredSwarmId = null;
            hideTooltip();
            renderBreadcrumbs();
            renderConstellationNow();
            if (hitSwarm.visibleCount < (hitSwarm.memberCount || 0) || km.data?.summary?.capped) {
              expandClusterRemote(hitSwarm.id);
            }
            return;
          }
          km.selectedNodeId = null;
          km.selectedSig = null;
          km.selectedRibbon = null;
          if (km.egoOnly) {
            km.egoOnly = false;
            applyFiltersAndPaths();
            updateHudKpis();
          }
          renderInspector();
          renderConstellationNow();
        }
      });

      canvas.addEventListener('dblclick', (ev) => {
        const pt = screenToWorld(ev.clientX, ev.clientY, canvas);
        const hit = findNodeAtWorldPos(pt.x, pt.y);
        if (hit) {
          km.selectedNodeId = hit.id;
          centerOnNode(hit);
          renderInspector();
          renderConstellationNow();
        }
      });

      canvas.addEventListener(
        'wheel',
        (ev) => {
          ev.preventDefault();
          km.cameraTarget = null;
          const factor = ev.deltaY < 0 ? 1.12 : 0.89;
          const rect = canvas.getBoundingClientRect();
          const sx = ev.clientX - rect.left;
          const sy = ev.clientY - rect.top;
          const beforeX = (sx - rect.width / 2) / km.camera.zoom + km.camera.x;
          const beforeY = (sy - rect.height / 2) / km.camera.zoom + km.camera.y;
          km.camera.zoom = Math.max(0.06, Math.min(4.2, km.camera.zoom * factor));
          km.camera.x = beforeX - (sx - rect.width / 2) / km.camera.zoom;
          km.camera.y = beforeY - (sy - rect.height / 2) / km.camera.zoom;
          drawConstellationFrame(performance.now());
        },
        { passive: false },
      );
    }

    function initOnce() {
      if (km.initialized) return;
      km.initialized = true;

      document.querySelectorAll('[data-kmap-lens]').forEach((btn) => {
        btn.addEventListener('click', () => setLens(btn.getAttribute('data-kmap-lens')));
      });

      document.getElementById('kmap-search')?.addEventListener('input', (e) => {
        km.search = e.target.value || '';
        applyFiltersAndPaths();
        updateHudKpis();
        renderActiveLens();
      });

      document.getElementById('kmap-scope')?.addEventListener('change', (e) => {
        km.scope = e.target.value || 'unified';
        km.sunburstTrail = [];
        km.needsFit = true;
        fetchKnowledgeMap({ preservePositions: false });
      });

      document.getElementById('kmap-color-by')?.addEventListener('change', (e) => {
        km.colorBy = e.target.value || 'category';
        updateHudKpis();
        renderActiveLens();
      });

      document.getElementById('kmap-sig-filter')?.addEventListener('change', (e) => {
        km.sigFilter = e.target.value || 'ALL';
        applyFiltersAndPaths();
        updateHudKpis();
        renderActiveLens();
      });

      document.getElementById('kmap-source-box-jump')?.addEventListener('change', (e) => {
        const boxClusterId = String(e.target.value || '').trim();
        if (!boxClusterId) {
          fitToScreen();
          renderActiveLens();
          return;
        }
        const cl = km.swarmClusterById.get(boxClusterId);
        if (cl) {
          km.camera.x = Number.isFinite(cl.anchorX) ? cl.anchorX : 0;
          km.camera.y = Number.isFinite(cl.anchorY) ? cl.anchorY : 0;
          km.camera.zoom = Math.max(0.75, Math.min(1.4, km.camera.zoom));
        }
        km.expandedSwarmIds.add(boxClusterId);
        renderActiveLens();
        expandClusterRemote(boxClusterId);
      });

      document.getElementById('kmap-opt-whispers')?.addEventListener('change', (e) => {
        km.includeWhispers = Boolean(e.target.checked);
        fetchKnowledgeMap({ preservePositions: true });
      });

      document.getElementById('kmap-opt-meronyms')?.addEventListener('change', (e) => {
        km.includeMeronyms = Boolean(e.target.checked);
        fetchKnowledgeMap({ preservePositions: true });
      });

      document.getElementById('kmap-opt-synonyms')?.addEventListener('change', (e) => {
        km.includeSynonyms = Boolean(e.target.checked);
        fetchKnowledgeMap({ preservePositions: true });
      });

      document.getElementById('kmap-opt-labels')?.addEventListener('change', (e) => {
        km.showLabels = Boolean(e.target.checked);
        renderActiveLens();
      });

      document.getElementById('kmap-opt-swarm')?.addEventListener('change', (e) => {
        km.swarmMode = Boolean(e.target.checked);
        km.expandedSwarmIds.clear();
        km.hoveredSwarmId = null;
        rebuildSimulationNodes(new Map());
        applyFiltersAndPaths();
        updateHudKpis();
        km.needsFit = true;
        renderActiveLens();
      });

      document.getElementById('kmap-opt-hide-orphans')?.addEventListener('change', (e) => {
        km.hideOrphans = Boolean(e.target.checked);
        applyFiltersAndPaths();
        updateHudKpis();
        renderActiveLens();
      });

      document.getElementById('kmap-opt-flow')?.addEventListener('change', (e) => {
        km.animateFlow = Boolean(e.target.checked);
        renderActiveLens();
      });

      document.getElementById('kmap-opt-grid')?.addEventListener('change', (e) => {
        km.showAstrolabeGrid = Boolean(e.target.checked);
        renderActiveLens();
      });

      document.querySelectorAll('[data-kmap-axis]').forEach((chip) => {
        chip.addEventListener('click', () => {
          const ax = chip.getAttribute('data-kmap-axis');
          if (km.enabledAxes.has(ax)) {
            km.enabledAxes.delete(ax);
            chip.classList.remove('active');
          } else {
            km.enabledAxes.add(ax);
            chip.classList.add('active');
          }
          applyFiltersAndPaths();
          updateHudKpis();
          renderActiveLens();
        });
      });

      document.getElementById('kmap-btn-clear-path')?.addEventListener('click', () => {
        km.pathStartId = null;
        km.pathEndId = null;
        recomputeShortestPath();
        renderActiveLens();
      });

      document.getElementById('kmap-btn-refresh')?.addEventListener('click', () => {
        fetchKnowledgeMap({ preservePositions: true });
      });

      document.getElementById('kmap-btn-fit')?.addEventListener('click', () => {
        if (km.lens === 'sunburst') {
          km.sunburstTrail = [];
          renderBreadcrumbs();
          renderSunburst();
          return;
        }
        km.expandedSwarmIds.clear();
        km.hoveredSwarmId = null;
        fitToScreen();
        renderActiveLens();
      });

      document.getElementById('kmap-btn-physics')?.addEventListener('click', (e) => {
        km.physicsRunning = !km.physicsRunning;
        e.currentTarget.textContent = km.physicsRunning ? 'Pause Physics' : 'Resume Physics';
        if (km.physicsRunning) {
          km.alpha = Math.max(km.alpha, 0.35);
          startAnimationLoop();
        }
      });

      document.getElementById('kmap-btn-relayout')?.addEventListener('click', () => {
        if (!km.data) return;
        if (km.lens !== 'constellation') setLens('constellation');
        rebuildSimulationNodes(new Map());
        applyFiltersAndPaths();
        km.alpha = 1;
        km.needsFit = true;
        fitToScreen();
        renderConstellationNow();
      });

      document.getElementById('kmap-btn-export-png')?.addEventListener('click', exportPng);
      document.getElementById('kmap-btn-export-json')?.addEventListener('click', exportJson);

      document.getElementById('kmap-synth-mode')?.addEventListener('change', async (e) => {
        const mode = e.target.value === 'passive' ? 'passive' : 'manual';
        const { observer, role } = getObs();
        const res = await fetch('/api/synthesis/mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode, observer, role }),
        }).then((r) => r.json());
        if (res.state) window.OdinObservatory?.applyState?.(res.state, false);
        await fetchKnowledgeMap({ preservePositions: true });
        notifyToast(
          `In-House Synthesis: ${mode.toUpperCase()}`,
          'ok',
          mode === 'passive'
            ? 'Passive neuro-symbolic cluster & thesis synthesis active.'
            : 'Switched to manual synthesis trigger.',
        );
      });

      document.getElementById('kmap-btn-ingest-thought')?.addEventListener('click', async () => {
        const inp = document.getElementById('kmap-thought-input');
        const text = inp?.value?.trim() || '';
        if (!text) {
          notifyToast('Enter a Thought or Claim First', 'info');
          return;
        }
        const { observer, role } = getObs();
        const res = await fetch('/api/synthesis/ingest-thought', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, observer, role }),
        }).then((r) => r.json());
        if (!res.ok) {
          notifyToast('Ingest Failed', 'error', res.error || 'Could not ingest thought.');
          return;
        }
        if (inp) inp.value = '';
        if (res.state) window.OdinObservatory?.applyState?.(res.state, true);
        await fetchKnowledgeMap({ preservePositions: true });
        if (res.cardNuid && km.nodesById.has(res.cardNuid)) {
          km.selectedNodeId = res.cardNuid;
          renderInspector();
          renderActiveLens();
        }
        notifyToast(
          `Ingested: ${res.title} (${res.sig})`,
          'ok',
          `${res.roleLabel} • +${res.tags?.length ?? 0} tags • ${res.edgesCreated ?? 0} link(s)`,
        );
      });

      document.getElementById('kmap-btn-synthesize')?.addEventListener('click', async () => {
        const { observer, role } = getObs();
        const selectedNuids = [];
        if (km.selectedNodeId && km.nodesById.get(km.selectedNodeId)?.nuid) {
          selectedNuids.push(km.nodesById.get(km.selectedNodeId).nuid);
        }
        if (km.pathStartId && km.nodesById.get(km.pathStartId)?.nuid && !selectedNuids.includes(km.nodesById.get(km.pathStartId).nuid)) {
          selectedNuids.push(km.nodesById.get(km.pathStartId).nuid);
        }
        if (km.pathEndId && km.nodesById.get(km.pathEndId)?.nuid && !selectedNuids.includes(km.nodesById.get(km.pathEndId).nuid)) {
          selectedNuids.push(km.nodesById.get(km.pathEndId).nuid);
        }
        const res = await fetch('/api/synthesis/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            selectedNuids: selectedNuids.length >= 2 ? selectedNuids : [],
            commitMode: 'stage',
            useLoopbackLm: false,
            maxNew: 2,
            observer,
            role,
          }),
        }).then((r) => r.json());
        if (res.state) window.OdinObservatory?.applyState?.(res.state, false);
        await fetchKnowledgeMap({ preservePositions: true });
        const firstStaged = res.staged?.[0] ?? res.stagedTheses?.[0];
        if (firstStaged && km.nodesById.has(firstStaged.id)) {
          km.selectedNodeId = firstStaged.id;
          const stagedNode = km.nodesById.get(firstStaged.id);
          if (stagedNode?.swarmId) {
            km.expandedSwarmIds.add(stagedNode.swarmId);
          }
          renderInspector();
          renderActiveLens();
        }
        notifyToast(
          'In-House Thesis Synthesized',
          (res.staged?.length ?? 0) > 0 ? 'ok' : 'info',
          firstStaged
            ? `Staged "${firstStaged.title}" (${firstStaged.sig}) — click Solidify to commit to Vault.`
            : `Scanned ${res.discoveredClusters ?? 0} cluster(s).`,
        );
      });

      document.getElementById('kmap-btn-reconcile')?.addEventListener('click', async () => {
        try {
          const { observer, role } = getObs();
          const scan = await fetch('/api/reconcile/scan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ observer, role }),
          }).then((r) => r.json());
          const sum = scan.summary ?? {};
          const byKind = sum.byKind ?? {};
          notifyToast(
            'Canon Fact-Check Complete',
            sum.contradictions > 0 ? 'warn' : 'ok',
            `${sum.total ?? 0} proposals (links=${byKind.auto_link ?? 0}, reparent=${byKind.reparent_synset ?? 0}, reSIG=${byKind.reclassify_sig ?? 0}, conflicts=${sum.contradictions ?? 0})`,
          );

          const box = document.getElementById('kmap-inspector');
          const proposals = scan.proposals ?? [];
          if (box) {
            box.innerHTML = `
            <div class="panel-card">
              <div class="panel-header">
                <span class="panel-title">Canon Fact-Check (${proposals.length})</span>
                <button id="km-rec-back" class="sm" type="button">Overview</button>
              </div>
              <div class="muted" style="font-size:11px;">
                Auto-Links=${byKind.auto_link ?? 0} • Reparents=${byKind.reparent_synset ?? 0} • Re-SIG=${byKind.reclassify_sig ?? 0} • Appends=${byKind.append_card_fact ?? 0} • Conflicts=${sum.contradictions ?? 0}
              </div>
              <div style="display:flex; flex-direction:column; gap:5px; margin-top:4px;">
                ${sum.highConfidence > 0 ? '<button id="km-rec-apply-hi" class="emerald sm" type="button">Apply All High-Confidence (≥85%) →</button>' : ''}
                <button id="km-rec-open-ygg" class="teal sm" type="button">Open Full Review &amp; Sleep Cycle →</button>
              </div>
              <div style="display:flex; flex-direction:column; gap:5px; margin-top:6px;">
                ${proposals.length === 0 ? '<div class="muted" style="font-size:11px;">Canon is clean — no unresolved proposals found.</div>' : proposals.slice(0, 20).map((p) => `
                  <div class="telemetry-block" style="padding:6px 8px;">
                    <div style="display:flex; justify-content:space-between; gap:4px; align-items:center;">
                      <span class="pill ${p.kind === 'contradiction_flag' ? 'crimson' : 'cyan'}" style="font-size:9px;">${escapeHtml(p.kind.replace(/_/g, ' '))} (${Math.round((p.confidence || 0) * 100)}%)</span>
                      ${p.kind !== 'contradiction_flag' ? `<button type="button" class="sm emerald" data-km-rec-apply="${escapeHtml(p.id)}">Apply</button>` : ''}
                    </div>
                    <div style="font-size:11px; margin-top:3px;">${escapeHtml(p.summary)}</div>
                  </div>`).join('')}
              </div>
            </div>
          `;
            document.getElementById('km-rec-back')?.addEventListener('click', () => renderInspector());
            document.getElementById('km-rec-open-ygg')?.addEventListener('click', () => {
              window.OdinObservatory?.switchWorkspace?.('yggdrasil');
              window.OdinObservatory?.switchYggSubtab?.('whispers');
            });
            document.getElementById('km-rec-apply-hi')?.addEventListener('click', async () => {
              const res = await fetch('/api/reconcile/apply', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ applyHighConfidence: true, minConfidence: 0.85, observer, role }),
              }).then((r) => r.json());
              if (res.state) window.OdinObservatory?.applyState?.(res.state, true);
              await fetchKnowledgeMap({ preservePositions: true });
              notifyToast('High-Confidence Proposals Applied', 'ok', `${res.applied?.length ?? 0} applied.`);
            });
            box.querySelectorAll('[data-km-rec-apply]').forEach((btn) => {
              btn.addEventListener('click', async () => {
                const id = btn.getAttribute('data-km-rec-apply');
                const res = await fetch('/api/reconcile/apply', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ proposalIds: [id], observer, role }),
                }).then((r) => r.json());
                if (res.state) window.OdinObservatory?.applyState?.(res.state, true);
                await fetchKnowledgeMap({ preservePositions: true });
                notifyToast('Applied Proposal', 'ok', `${res.applied?.length ?? 0} applied.`);
              });
            });
          }
        } catch (err) {
          notifyToast('Reconcile Scan Failed', 'error', err.message || 'Unknown error');
        }
      });

      window.addEventListener('keydown', (ev) => {
        if (ev.key !== 'Escape') return;
        const ws = document.getElementById('ws-kmap');
        if (!ws || !ws.classList.contains('active')) return;
        const tag = document.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (km.selectedNodeId || km.selectedSig || km.selectedRibbon || km.egoOnly) {
          const wasEgo = km.egoOnly;
          resetToOverview({ clearFilters: false, switchToConstellation: false, refit: wasEgo });
        }
      });

      bindCanvasInteraction();

      const viewport = document.getElementById('kmap-viewport');
      if (viewport && typeof ResizeObserver === 'function') {
        const ro = new ResizeObserver(() => {
          const ws = document.getElementById('ws-kmap');
          if (ws && ws.classList.contains('active')) {
            renderActiveLens();
          }
        });
        ro.observe(viewport);
      }
    }

    function ensureEmptyGraphShell() {
      if (km.data) return;
      km.data = {
        summary: {
          totalNodes: 0,
          totalEdges: 0,
          totalVaultNodes: 0,
          totalVaultEdges: 0,
          capped: false,
          visibleNodes: 0,
          cardCount: 0,
          synsetCount: 0,
          hybridCount: 0,
          frontierCount: 0,
          activeSigCount: 0,
          swarmCount: 0,
          sealedCount: 0,
          whisperNodesCount: 0,
        },
        nodes: [],
        edges: [],
        swarmClusters: [],
        swarmBridges: [],
        sigAtlas: [],
        chordMatrix: { domains: [], ribbons: [] },
        bspTiling: [],
        epistemicKanban: [],
        synthesisClusters: [],
        stagedTheses: [],
      };
      km.nodesById = new Map();
      km.edgeKeys = new Set();
      km.swarmClusters = [];
      km.swarmClusterById = new Map();
      km.swarmBridges = [];
      km.simNodes = [];
      km.simNodeById = new Map();
      km.filteredNodes = [];
      km.filteredNodeSet = new Set();
      km.filteredEdges = [];
      km.adjMap = new Map();
    }

    function renderLiveBanner(snapshot = null) {
      const banner = document.getElementById('kmap-live-ingest-banner');
      if (!banner) return;
      const phaseEl = document.getElementById('kmap-live-phase');
      const countsEl = document.getElementById('kmap-live-counts');
      const fillEl = document.getElementById('kmap-live-fill');
      const stopBtn = document.getElementById('kmap-live-stop-btn');

      if (!km.liveIngest.active && !snapshot) {
        banner.style.display = 'none';
        return;
      }
      banner.style.display = 'flex';
      const live = km.liveIngest;
      const totalCards = snapshot?.cardsSoFar ?? Math.max(live.cardsAdded, km.simNodes.length);
      const totalLinks = snapshot?.linksSoFar ?? Math.max(live.linksAdded, km.data?.edges?.length ?? 0);
      if (phaseEl) {
        if (snapshot?.stopRequested) {
          phaseEl.textContent = 'Stopping...';
          phaseEl.className = 'pill warn';
        } else if (snapshot?.phase === 'stopped') {
          phaseEl.textContent = snapshot?.rolledBack ? 'Stopped & Rolled Back' : 'Stopped';
          phaseEl.className = 'pill warn';
        } else if (snapshot?.phase === 'failed') {
          phaseEl.textContent = 'Failed';
          phaseEl.className = 'pill crimson';
        } else if (snapshot?.phase === 'completed' || snapshot?.completed) {
          phaseEl.textContent = 'Live Growth Complete';
          phaseEl.className = 'pill safe';
        } else {
          phaseEl.textContent = snapshot?.phase ? `Live • ${String(snapshot.phase).replace(/_/g, ' ')}` : (live.label || 'Live Growth');
          phaseEl.className = 'pill cyan';
        }
      }
      if (countsEl) {
        countsEl.textContent = `Cards: ${totalCards} • Links: ${totalLinks} • ${live.batchesReceived} batches (${km.simNodes.length} nodes on map)`;
      }
      if (fillEl) {
        if (snapshot && snapshot.totalChunks > 0) {
          const pct = Math.max(5, Math.min(100, Math.round((snapshot.chunksDone / snapshot.totalChunks) * 100)));
          fillEl.classList.remove('indeterminate');
          fillEl.style.width = `${pct}%`;
        } else if (snapshot?.completed || snapshot?.phase === 'completed') {
          fillEl.classList.remove('indeterminate');
          fillEl.style.width = '100%';
        } else {
          fillEl.classList.add('indeterminate');
        }
      }
      if (stopBtn) {
        stopBtn.style.display = km.liveIngest.active ? '' : 'none';
        stopBtn.disabled = Boolean(snapshot?.stopRequested);
        stopBtn.textContent = snapshot?.stopRequested ? 'Stopping...' : 'Stop';
      }
    }

    function appendIncrementalNodesAndEdges(cards = [], links = [], { trackAsLive = false } = {}) {
      initOnce();
      ensureEmptyGraphShell();
      const model = window.OdinLiveGraphModel;
      const prevCount = km.simNodes.length;
      const nowMs = performance.now();
      let addedNodes = 0;
      let addedEdges = 0;

      let nonCoreCount = 0;
      for (const cl of km.swarmClusters) {
        if (cl.id !== 'swarm:core') nonCoreCount += 1;
      }

      const ensureClusterForNode = (rawNode) => {
        const meta = model?.clusterKeyForNode
          ? model.clusterKeyForNode(rawNode)
          : {
            id: rawNode.swarmId || `swarm:cat:${String(rawNode.category || rawNode.sig || 'general').toLowerCase()}`,
            label: rawNode.swarmLabel || rawNode.category || rawNode.sig || 'General',
            kind: 'category',
            dominantCategory: rawNode.category || 'General Purpose',
            dominantSig: rawNode.sig || 'CPT',
          };
        let cl = km.swarmClusterById.get(meta.id);
        if (!cl) {
          const anchor = Number.isFinite(rawNode.anchorX) && Number.isFinite(rawNode.anchorY)
            ? { anchorX: rawNode.anchorX, anchorY: rawNode.anchorY }
            : model?.computeClusterAnchor
              ? model.computeClusterAnchor(nonCoreCount++, meta.id)
              : { anchorX: 0, anchorY: 0 };
          cl = {
            id: meta.id,
            label: meta.label,
            kind: meta.kind,
            dominantSig: meta.dominantSig,
            dominantCategory: meta.dominantCategory,
            anchorX: anchor.anchorX,
            anchorY: anchor.anchorY,
            wellRadius: 85,
            memberCount: 0,
            connectedCount: 0,
            orphanCount: 0,
            whisperCount: 0,
            hubNodeId: rawNode.id,
            hubLabel: rawNode.label,
          };
          km.swarmClusters.push(cl);
          km.swarmClusterById.set(cl.id, cl);
        }
        return cl;
      };

      for (const rawNode of cards) {
        if (!rawNode || !rawNode.id) continue;
        const existingSim = km.simNodeById.get(rawNode.id);
        if (existingSim) {
          if (rawNode.label) existingSim.label = rawNode.label;
          if (rawNode.summary) existingSim.summary = rawNode.summary;
          if (rawNode.sig) existingSim.sig = rawNode.sig;
          if (rawNode.category) existingSim.category = rawNode.category;
          if (Array.isArray(rawNode.tags) && rawNode.tags.length > 0) existingSim.tags = rawNode.tags;
          existingSim._bornAtMs = nowMs;
          km.recencySeq += 1;
          existingSim._recencySeq = km.recencySeq;
          const dataNode = km.nodesById.get(rawNode.id);
          if (dataNode) Object.assign(dataNode, rawNode, { x: existingSim.x, y: existingSim.y });
          continue;
        }

        const cl = ensureClusterForNode(rawNode);
        cl.memberCount = (cl.memberCount || 0) + 1;
        cl.wellRadius = Math.max(70, Math.min(265, 42 + Math.sqrt(cl.memberCount) * 13));
        const role = rawNode.id === 'ODIN-RUNE-ROOT-FE-SYD'
          ? 'anchor'
          : cl.memberCount === 1
            ? 'hub'
            : (rawNode.swarmRole || 'member');
        const pos = model?.placeNodeInCluster
          ? model.placeNodeInCluster(cl, cl.memberCount - 1, rawNode.id, role)
          : { x: cl.anchorX, y: cl.anchorY };

        km.recencySeq += 1;
        const nodeRecord = {
          ...rawNode,
          swarmId: cl.id,
          swarmLabel: cl.label,
          anchorX: cl.anchorX,
          anchorY: cl.anchorY,
          wellRadius: cl.wellRadius,
          swarmRole: role,
          degree: Number(rawNode.degree || 0),
          _recencySeq: km.recencySeq,
        };
        const simNode = {
          ...nodeRecord,
          x: pos.x,
          y: pos.y,
          vx: 0,
          vy: 0,
          _bornAtMs: nowMs,
          radius:
            nodeRecord.id === 'ODIN-RUNE-ROOT-FE-SYD'
              ? 17
              : role === 'hub'
                ? 10.5
                : Math.max(6, Math.min(15.5, 6 + Math.sqrt(nodeRecord.degree || 0) * 1.6)),
        };
        km.data.nodes.push(nodeRecord);
        km.nodesById.set(nodeRecord.id, nodeRecord);
        km.simNodes.push(simNode);
        km.simNodeById.set(simNode.id, simNode);
        addedNodes += 1;
        if (trackAsLive) km.liveIngest.liveNodeIds.add(simNode.id);
      }

      for (const rawEdge of links) {
        if (!rawEdge || !rawEdge.source || !rawEdge.target || rawEdge.source === rawEdge.target) continue;
        if (!km.simNodeById.has(rawEdge.source) || !km.simNodeById.has(rawEdge.target)) continue;
        const rel = rawEdge.relation || 'related_to';
        const kind = rawEdge.kind || 'vault_link';
        const eKey = `${rawEdge.source}::${rawEdge.target}::${rel}::${kind}`;
        if (km.edgeKeys.has(eKey)) continue;
        km.edgeKeys.add(eKey);
        const edgeObj = {
          id: rawEdge.id || `live-km-${km.data.edges.length + 1}`,
          source: rawEdge.source,
          target: rawEdge.target,
          kind,
          axis: rawEdge.axis || 'associative',
          direction: rawEdge.direction || 'forward',
          relation: rel,
          isSecret: Boolean(rawEdge.isSecret),
        };
        km.data.edges.push(edgeObj);
        addedEdges += 1;
        if (trackAsLive) km.liveIngest.liveEdgeKeys.add(eKey);
        const sSim = km.simNodeById.get(edgeObj.source);
        const tSim = km.simNodeById.get(edgeObj.target);
        if (sSim) {
          sSim.degree = (sSim.degree || 0) + 1;
          sSim.radius = Math.max(6, Math.min(15.5, 6 + Math.sqrt(sSim.degree) * 1.6));
        }
        if (tSim) {
          tSim.degree = (tSim.degree || 0) + 1;
          tSim.radius = Math.max(6, Math.min(15.5, 6 + Math.sqrt(tSim.degree) * 1.6));
        }
      }

      if (addedNodes > 0 || addedEdges > 0) {
        assignYggdrasilSectors(km.simNodes, { snapUnplaced: false });
        km.data.summary.totalNodes = km.simNodes.length;
        km.data.summary.totalEdges = km.data.edges.length;
        km.data.summary.cardCount = km.simNodes.filter((n) => n.kind === 'card').length;
        km.data.summary.swarmCount = km.swarmClusters.length;
        applyFiltersAndPaths();
        if (prevCount <= 2 && km.filteredNodes.length > 0) {
          km.needsFit = true;
        }
        if (addedNodes > 0) {
          const newest = km.simNodes[km.simNodes.length - 1];
          if (newest) {
            pushThinkingFx('ingest', {
              targetX: newest.x,
              targetY: newest.y,
              color: '#14b8a6',
              durationMs: 850,
            });
          }
        }
        km.alpha = Math.max(km.alpha, 0.24);
      }

      return { addedNodes, addedEdges };
    }

    async function expandClusterRemote(clusterId) {
      if (!clusterId || km.expandingSwarmIds.has(clusterId)) return;
      km.expandingSwarmIds.add(clusterId);
      renderConstellationNow();
      try {
        const { observer, role } = getObs();
        const qs = new URLSearchParams({
          observer,
          role,
          scope: km.scope,
          includeWhispers: String(km.includeWhispers),
          includeMeronyms: String(km.includeMeronyms),
          includeSynonyms: String(km.includeSynonyms),
          expandCluster: clusterId,
          clusterLimit: '250',
        });
        const res = await fetch(`/api/knowledge-map?${qs.toString()}`);
        if (!res.ok) return;
        const payload = await res.json();
        if (Array.isArray(payload.nodes) || Array.isArray(payload.edges)) {
          appendIncrementalNodesAndEdges(payload.nodes ?? [], payload.edges ?? [], { trackAsLive: false });
          updateHudKpis();
          renderInspector();
        }
      } catch {
        // ignore network error; partial local members stay expanded
      } finally {
        km.expandingSwarmIds.delete(clusterId);
        renderConstellationNow();
      }
    }

    window.OdinKnowledgeMap = {
      async onActivate() {
        initOnce();
        if (!km.liveIngest.active) {
          await fetchKnowledgeMap({ preservePositions: Boolean(km.data) });
        } else {
          ensureEmptyGraphShell();
        }
        requestAnimationFrame(() => {
          if (km.needsFit && km.filteredNodes.length > 0) fitToScreen();
          renderActiveLens();
        });
      },
      async refresh() {
        if (!km.initialized) return;
        await fetchKnowledgeMap({ preservePositions: true });
      },
      emitThinkingPulse(kind = 'ingest', opts = {}) {
        const ws = document.getElementById('ws-kmap');
        if (!ws || !ws.classList.contains('active') || km.lens !== 'constellation') return;
        let targetNode = null;
        if (opts.nodeId) targetNode = km.simNodeById.get(opts.nodeId) ?? null;
        if (!targetNode && opts.title) {
          const low = String(opts.title).trim().toLowerCase();
          targetNode = km.simNodes.find((n) => String(n.label || '').toLowerCase() === low) ?? null;
        }
        if (!targetNode && km.selectedNodeId) targetNode = km.simNodeById.get(km.selectedNodeId) ?? null;
        if (!targetNode && km.sectors.length > 0) {
          const sec = km.sectors[0];
          pushThinkingFx(kind, {
            fromX: 0,
            fromY: 0,
            ctrlX: sec.ctrlX,
            ctrlY: sec.ctrlY,
            targetX: sec.hubX,
            targetY: sec.hubY,
            durationMs: opts.durationMs,
            color: opts.color,
          });
          return;
        }
        const tx = targetNode?.x ?? 180;
        const ty = targetNode?.y ?? 0;
        const sec = targetNode?.sectorId ? km.sectorById.get(targetNode.sectorId) : null;
        pushThinkingFx(kind, {
          fromX: 0,
          fromY: 0,
          ctrlX: sec?.ctrlX ?? tx * 0.45,
          ctrlY: sec?.ctrlY ?? ty * 0.45,
          targetX: tx,
          targetY: ty,
          durationMs: opts.durationMs,
          color: opts.color,
        });
      },
      flyToWorld(x = 0, y = 0, zoom = 0.85) {
        km.cameraTarget = { x: Number(x) || 0, y: Number(y) || 0, zoom: Math.max(0.1, Math.min(3.5, Number(zoom) || 0.85)) };
        startAnimationLoop();
      },
      beginLiveIngest({ label = 'Ingesting...', jobId = null } = {}) {
        initOnce();
        ensureEmptyGraphShell();
        if (km.liveIngest.hideTimer) {
          clearTimeout(km.liveIngest.hideTimer);
          km.liveIngest.hideTimer = null;
        }
        km.liveIngest.active = true;
        km.liveIngest.jobId = jobId;
        km.liveIngest.label = label;
        km.liveIngest.batchesReceived = 0;
        km.liveIngest.cardsAdded = 0;
        km.liveIngest.linksAdded = 0;
        km.liveIngest.liveNodeIds.clear();
        km.liveIngest.liveEdgeKeys.clear();
        if (km.lens !== 'constellation') {
          setLens('constellation');
        }
        renderLiveBanner({ phase: 'reading_text', cardsSoFar: 0, linksSoFar: 0 });
        startAnimationLoop();
      },
      updateLiveIngestStatus(snapshot) {
        if (!snapshot) return;
        initOnce();
        ensureEmptyGraphShell();
        if (!km.liveIngest.active) {
          km.liveIngest.active = true;
          km.liveIngest.batchesReceived = 0;
          km.liveIngest.cardsAdded = 0;
          km.liveIngest.linksAdded = 0;
        }
        km.liveIngest.jobId = snapshot.jobId || km.liveIngest.jobId;
        renderLiveBanner(snapshot);
        startAnimationLoop();
      },
      appendLiveGraphBatch(batch) {
        if (!batch) return;
        initOnce();
        ensureEmptyGraphShell();
        if (km.liveIngest.hideTimer) {
          clearTimeout(km.liveIngest.hideTimer);
          km.liveIngest.hideTimer = null;
        }
        km.liveIngest.active = true;
        km.liveIngest.jobId = batch.jobId || km.liveIngest.jobId;
        km.liveIngest.batchesReceived += 1;
        const cards = Array.isArray(batch.cards) ? batch.cards : [];
        const links = Array.isArray(batch.links) ? batch.links : [];
        const { addedNodes, addedEdges } = appendIncrementalNodesAndEdges(cards, links, { trackAsLive: true });
        km.liveIngest.cardsAdded += addedNodes;
        km.liveIngest.linksAdded += addedEdges;
        const now = Date.now();
        if (now - km.liveIngest.lastHudSyncMs >= 100 || km.liveIngest.batchesReceived === 1) {
          km.liveIngest.lastHudSyncMs = now;
          updateHudKpis();
          renderLiveBanner(batch);
        }
        if (km.lens === 'constellation') {
          renderConstellationNow();
        }
      },
      endLiveIngest(info = {}) {
        if (!km.liveIngest.active && km.liveIngest.batchesReceived === 0) return;
        km.liveIngest.active = false;
        if (info?.stopped && info?.rolledBack && (km.liveIngest.liveNodeIds.size > 0 || km.liveIngest.liveEdgeKeys.size > 0) && km.data) {
          const dropNodes = km.liveIngest.liveNodeIds;
          const dropEdges = km.liveIngest.liveEdgeKeys;
          km.data.edges = km.data.edges.filter((e) => {
            const k = `${e.source}::${e.target}::${e.relation || 'related_to'}::${e.kind || 'vault_link'}`;
            if (dropEdges.has(k) || dropNodes.has(e.source) || dropNodes.has(e.target)) {
              km.edgeKeys.delete(k);
              return false;
            }
            return true;
          });
          km.data.nodes = km.data.nodes.filter((n) => !dropNodes.has(n.id));
          km.simNodes = km.simNodes.filter((n) => !dropNodes.has(n.id));
          for (const id of dropNodes) {
            km.nodesById.delete(id);
            km.simNodeById.delete(id);
          }
          applyFiltersAndPaths();
        }
        km.liveIngest.liveNodeIds.clear();
        km.liveIngest.liveEdgeKeys.clear();
        updateHudKpis();
        renderLiveBanner({
          ...info,
          completed: !info?.stopped && info?.phase !== 'failed',
        });
        if (km.liveIngest.hideTimer) clearTimeout(km.liveIngest.hideTimer);
        km.liveIngest.hideTimer = setTimeout(() => {
          km.liveIngest.hideTimer = null;
          renderLiveBanner(null);
        }, 2200);
      },
      async resetForWorkspaceChange() {
        stopAnimationLoop();
        if (km.liveIngest.hideTimer) {
          clearTimeout(km.liveIngest.hideTimer);
          km.liveIngest.hideTimer = null;
        }
        km.liveIngest.active = false;
        km.liveIngest.batchesReceived = 0;
        km.liveIngest.liveNodeIds.clear();
        km.liveIngest.liveEdgeKeys.clear();
        renderLiveBanner(null);
        km.data = null;
        km.edgeKeys.clear();
        km.expandingSwarmIds.clear();
        km.selectedNodeId = null;
        km.selectedSig = null;
        km.selectedRibbon = null;
        km.hoveredNodeId = null;
        km.hoveredSwarmId = null;
        km.expandedSwarmIds.clear();
        km.swarmClusters = [];
        km.swarmClusterById.clear();
        km.swarmBridges = [];
        km.renderedHulls = [];
        km.egoOnly = false;
        km.sigFilter = 'ALL';
        km.search = '';
        km.sunburstTrail = [];
        km.pathStartId = null;
        km.pathEndId = null;
        km.pathNodeIds = new Set();
        km.pathEdgeKeys = new Set();
        km.pathOrdered = [];
        km.draggingNode = null;
        km.panning = false;
        km.needsFit = true;
        const sigSel = document.getElementById('kmap-sig-filter');
        if (sigSel) sigSel.value = 'ALL';
        const searchInp = document.getElementById('kmap-search');
        if (searchInp) searchInp.value = '';
        hideTooltip();
        const ws = document.getElementById('ws-kmap');
        if (km.initialized && ws && ws.classList.contains('active')) {
          await fetchKnowledgeMap({ preservePositions: false });
          requestAnimationFrame(() => {
            if (km.needsFit) fitToScreen();
            renderActiveLens();
          });
        }
      },
    };
  }) ();
