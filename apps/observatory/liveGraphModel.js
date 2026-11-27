// Pure browser + Node-testable live graph batching, clustering, and render capping model.
// Stays strictly in Observatory (never imported by @workspace/core).
(() => {
  'use strict';

  const DEFAULT_VISIBLE_NODE_CAP = 320;
  const CLUSTER_COLLAPSE_THRESHOLD = 120;
  const MAX_EXPANDED_CLUSTER_NODES = 180;
  const ROOT_ANCHOR_ID = 'ODIN-RUNE-ROOT-FE-SYD';
  const GOLDEN_ANGLE = 2.399963229728653;

  function slugifyClusterKey(raw) {
    return String(raw || 'general')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'general';
  }

  function clusterKeyForNode(node) {
    if (!node) {
      return {
        id: 'swarm:cat:general',
        label: 'General Purpose',
        kind: 'category',
        dominantCategory: 'General Purpose',
        dominantSig: 'CPT',
      };
    }
    if (node.id === ROOT_ANCHOR_ID || node.nuid === ROOT_ANCHOR_ID) {
      return {
        id: 'swarm:core',
        label: 'Core Anchors',
        kind: 'core',
        dominantCategory: node.category || 'General Purpose',
        dominantSig: node.sig || 'RUNE',
      };
    }
    if (typeof node.swarmId === 'string' && node.swarmId.trim()) {
      const swId = node.swarmId.trim();
      const cat = node.category || 'General Purpose';
      return {
        id: swId,
        label: node.swarmLabel || cat || node.sig || 'Cluster',
        kind: swId === 'swarm:core'
          ? 'core'
          : swId.startsWith('swarm:topic:')
            ? 'topic'
            : swId.startsWith('swarm:sig:')
              ? 'sig'
              : 'category',
        dominantCategory: cat,
        dominantSig: node.sig || 'CPT',
      };
    }
    const category = String(node.category || node.sig || 'General Purpose').trim() || 'General Purpose';
    return {
      id: `swarm:cat:${slugifyClusterKey(category)}`,
      label: category,
      kind: 'category',
      dominantCategory: category,
      dominantSig: node.sig || 'CPT',
    };
  }

  function computeClusterAnchor(index, clusterId) {
    if (clusterId === 'swarm:core') {
      return { anchorX: 0, anchorY: 0 };
    }
    const idx = Math.max(0, Number(index) || 0);
    const ang = idx * GOLDEN_ANGLE;
    const r = 280 + Math.sqrt(idx + 1) * 240;
    return {
      anchorX: Math.round(Math.cos(ang) * r * 10) / 10,
      anchorY: Math.round(Math.sin(ang) * r * 10) / 10,
    };
  }

  function computeClusterWellRadius(memberCount, isCore = false) {
    const count = Math.max(1, Number(memberCount) || 1);
    return isCore
      ? Math.max(96, Math.min(220, 60 + Math.sqrt(count) * 14))
      : Math.max(70, Math.min(265, 42 + Math.sqrt(count) * 13));
  }

  function placeNodeInCluster(cluster, localIdx, _nodeId, role = 'member') {
    const ax = Number.isFinite(cluster?.anchorX) ? cluster.anchorX : 0;
    const ay = Number.isFinite(cluster?.anchorY) ? cluster.anchorY : 0;
    const wellR = Math.max(60, Number(cluster?.wellRadius) || 110);
    if (role === 'hub' || role === 'anchor') {
      if (localIdx <= 0 || role === 'hub') {
        return { x: ax, y: ay };
      }
    }
    const idx = Math.max(0, Number(localIdx) || 0);
    const swSize = Math.max(12, Number(cluster?.memberCount) || 12);
    const frac = Math.min(0.95, Math.sqrt(idx + 1) / Math.max(3, Math.sqrt(swSize)));
    const r = 18 + wellR * 0.78 * frac;
    const th = idx * GOLDEN_ANGLE;
    return {
      x: ax + Math.cos(th) * r,
      y: ay + Math.sin(th) * r,
    };
  }

  function rankNodeImportance(node, maxSeq = 1) {
    if (!node) return -Infinity;
    if (node.id === ROOT_ANCHOR_ID || node.nuid === ROOT_ANCHOR_ID) return 1_000_000;
    const degree = Number(node.degree || 0);
    const hubBonus = node.swarmRole === 'hub' ? 18 : 0;
    const hybridBonus = node.kind === 'hybrid' ? 4 : 0;
    const seqVal = Number(node._recencySeq ?? node.createdOrder ?? 0);
    const recency = maxSeq > 0 ? (seqVal / maxSeq) * 8 : 0;
    return (degree * 6) + hubBonus + hybridBonus + recency;
  }

  function selectCappedVisibleNodes(
    nodes,
    {
      maxVisibleNodes = DEFAULT_VISIBLE_NODE_CAP,
      collapseThreshold = CLUSTER_COLLAPSE_THRESHOLD,
      expandedClusterIds = new Set(),
      focusNodeIds = new Set(),
      maxPerExpandedCluster = MAX_EXPANDED_CLUSTER_NODES,
    } = {},
  ) {
    const list = Array.isArray(nodes) ? nodes : [];
    const totalNodes = list.length;
    const clusterMode = totalNodes > collapseThreshold;
    if (totalNodes === 0) {
      return {
        clusterMode: false,
        visibleNodes: [],
        visibleNodeSet: new Set(),
        cappedOutCount: 0,
        totalNodes: 0,
      };
    }

    let maxSeq = 1;
    for (let i = 0; i < totalNodes; i += 1) {
      const seq = Number(list[i]._recencySeq ?? list[i].createdOrder ?? i + 1);
      if (seq > maxSeq) maxSeq = seq;
    }

    const cap = Math.max(1, Number(maxVisibleNodes) || DEFAULT_VISIBLE_NODE_CAP);
    if (!clusterMode && totalNodes <= cap) {
      const visibleNodeSet = new Set(list.map((n) => n.id));
      return {
        clusterMode: false,
        visibleNodes: list.slice(),
        visibleNodeSet,
        cappedOutCount: 0,
        totalNodes,
      };
    }

    const picked = [];
    const seenIds = new Set();
    const tryAdd = (n) => {
      if (!n || seenIds.has(n.id)) return false;
      seenIds.add(n.id);
      picked.push(n);
      return true;
    };

    // 1. Always preserve root anchor & explicitly focused/path/selected nodes
    for (let i = 0; i < totalNodes; i += 1) {
      const n = list[i];
      if (n.id === ROOT_ANCHOR_ID || focusNodeIds.has(n.id)) {
        tryAdd(n);
      }
    }

    // 2. Prioritize members of explicitly expanded clusters (up to maxPerExpandedCluster each)
    if (expandedClusterIds && expandedClusterIds.size > 0) {
      const byCluster = new Map();
      for (let i = 0; i < totalNodes; i += 1) {
        const n = list[i];
        const swId = n.swarmId || clusterKeyForNode(n).id;
        if (!expandedClusterIds.has(swId)) continue;
        let arr = byCluster.get(swId);
        if (!arr) {
          arr = [];
          byCluster.set(swId, arr);
        }
        arr.push(n);
      }
      for (const members of byCluster.values()) {
        members.sort((a, b) => rankNodeImportance(b, maxSeq) - rankNodeImportance(a, maxSeq));
        const limit = Math.min(members.length, maxPerExpandedCluster);
        for (let i = 0; i < limit && picked.length < cap; i += 1) {
          tryAdd(members[i]);
        }
      }
    }

    // 3. Reserve cluster hubs so every category cluster stays anchored
    if (picked.length < cap) {
      for (let i = 0; i < totalNodes && picked.length < cap; i += 1) {
        const n = list[i];
        if (n.swarmRole === 'hub') {
          tryAdd(n);
        }
      }
    }

    // 4. Fill remaining budget with newest & most-connected nodes globally
    if (picked.length < cap && totalNodes > picked.length) {
      const ranked = list
        .slice()
        .sort((a, b) => rankNodeImportance(b, maxSeq) - rankNodeImportance(a, maxSeq));
      for (let i = 0; i < ranked.length && picked.length < cap; i += 1) {
        tryAdd(ranked[i]);
      }
    }

    return {
      clusterMode,
      visibleNodes: picked,
      visibleNodeSet: seenIds,
      cappedOutCount: Math.max(0, totalNodes - picked.length),
      totalNodes,
    };
  }

  function createLiveGraphState({
    maxVisibleNodes = DEFAULT_VISIBLE_NODE_CAP,
    collapseThreshold = CLUSTER_COLLAPSE_THRESHOLD,
    maxPerExpandedCluster = MAX_EXPANDED_CLUSTER_NODES,
  } = {}) {
    const nodes = [];
    const nodesById = new Map();
    const edges = [];
    const edgeKeys = new Set();
    const clustersById = new Map();
    const clustersOrder = [];
    const expandedClusterIds = new Set();
    const liveJobNodeIds = new Set();
    const liveJobEdgeKeys = new Set();
    let recencySeq = 0;
    let nonCoreClusterCounter = 0;

    const ensureCluster = (meta) => {
      let cl = clustersById.get(meta.id);
      if (cl) return cl;
      const anchor = meta.id === 'swarm:core'
        ? { anchorX: 0, anchorY: 0 }
        : computeClusterAnchor(nonCoreClusterCounter++, meta.id);
      cl = {
        id: meta.id,
        label: meta.label,
        kind: meta.kind,
        dominantCategory: meta.dominantCategory,
        dominantSig: meta.dominantSig,
        anchorX: Number.isFinite(meta.anchorX) ? meta.anchorX : anchor.anchorX,
        anchorY: Number.isFinite(meta.anchorY) ? meta.anchorY : anchor.anchorY,
        wellRadius: Number.isFinite(meta.wellRadius) ? meta.wellRadius : 85,
        memberCount: 0,
        connectedCount: 0,
        hubNodeId: null,
        hubDegree: -1,
        _nextLocalIdx: 0,
      };
      clustersById.set(cl.id, cl);
      clustersOrder.push(cl);
      return cl;
    };

    const recomputeConnectedAndHubs = () => {
      for (const cl of clustersOrder) {
        cl.memberCount = 0;
        cl.connectedCount = 0;
        cl.hubNodeId = null;
        cl.hubDegree = -1;
      }
      for (const n of nodes) {
        const cl = clustersById.get(n.swarmId);
        if (!cl) continue;
        cl.memberCount += 1;
        if ((n.degree || 0) > 0) cl.connectedCount += 1;
        const deg = Number(n.degree || 0);
        if (!cl.hubNodeId || deg > cl.hubDegree) {
          cl.hubNodeId = n.id;
          cl.hubDegree = deg;
        }
      }
      for (const cl of clustersOrder) {
        cl.wellRadius = computeClusterWellRadius(cl.memberCount, cl.id === 'swarm:core');
        if (cl.hubNodeId) {
          const hubNode = nodesById.get(cl.hubNodeId);
          if (hubNode) hubNode.swarmRole = hubNode.id === ROOT_ANCHOR_ID ? 'anchor' : 'hub';
        }
      }
    };

    const upsertNode = (rawNode, { trackLive = false } = {}) => {
      if (!rawNode || !rawNode.id) return { added: false, node: null };
      const existing = nodesById.get(rawNode.id);
      const clMeta = clusterKeyForNode(rawNode);
      if (Number.isFinite(rawNode.anchorX)) clMeta.anchorX = rawNode.anchorX;
      if (Number.isFinite(rawNode.anchorY)) clMeta.anchorY = rawNode.anchorY;
      if (Number.isFinite(rawNode.wellRadius)) clMeta.wellRadius = rawNode.wellRadius;
      const cl = ensureCluster(clMeta);

      if (existing) {
        if (rawNode.label) existing.label = rawNode.label;
        if (rawNode.sig) existing.sig = rawNode.sig;
        if (rawNode.category) existing.category = rawNode.category;
        if (rawNode.summary) existing.summary = rawNode.summary;
        if (Array.isArray(rawNode.tags) && rawNode.tags.length > 0) existing.tags = rawNode.tags;
        if (Number.isFinite(rawNode.degree)) {
          existing.degree = Math.max(existing.degree || 0, rawNode.degree);
        }
        recencySeq += 1;
        existing._recencySeq = recencySeq;
        return { added: false, node: existing };
      }

      cl.memberCount += 1;
      cl.wellRadius = computeClusterWellRadius(cl.memberCount, cl.id === 'swarm:core');
      const localIdx = cl._nextLocalIdx;
      cl._nextLocalIdx += 1;
      const role = rawNode.id === ROOT_ANCHOR_ID
        ? 'anchor'
        : cl.memberCount === 1
          ? 'hub'
          : (rawNode.swarmRole || 'member');
      const pos = Number.isFinite(rawNode.x) && Number.isFinite(rawNode.y)
        ? { x: rawNode.x, y: rawNode.y }
        : placeNodeInCluster(cl, localIdx, rawNode.id, role);

      recencySeq += 1;
      const node = {
        ...rawNode,
        swarmId: cl.id,
        swarmLabel: cl.label,
        anchorX: cl.anchorX,
        anchorY: cl.anchorY,
        wellRadius: cl.wellRadius,
        swarmRole: role,
        degree: Number(rawNode.degree || 0),
        x: pos.x,
        y: pos.y,
        _recencySeq: recencySeq,
      };
      if (role === 'hub' || !cl.hubNodeId) {
        cl.hubNodeId = node.id;
        cl.hubDegree = node.degree;
      }
      nodes.push(node);
      nodesById.set(node.id, node);
      if (trackLive) liveJobNodeIds.add(node.id);
      return { added: true, node };
    };

    const addEdge = (rawEdge, { trackLive = false } = {}) => {
      if (!rawEdge || !rawEdge.source || !rawEdge.target || rawEdge.source === rawEdge.target) return false;
      const rel = rawEdge.relation || 'related_to';
      const kind = rawEdge.kind || 'vault_link';
      const key = `${rawEdge.source}::${rawEdge.target}::${rel}::${kind}`;
      if (edgeKeys.has(key)) return false;
      edgeKeys.add(key);
      const edge = {
        id: rawEdge.id || `live-edge-${edges.length + 1}`,
        source: rawEdge.source,
        target: rawEdge.target,
        kind,
        axis: rawEdge.axis || 'associative',
        direction: rawEdge.direction || 'forward',
        relation: rel,
        isSecret: Boolean(rawEdge.isSecret),
      };
      edges.push(edge);
      if (trackLive) liveJobEdgeKeys.add(key);
      const sNode = nodesById.get(edge.source);
      const tNode = nodesById.get(edge.target);
      if (sNode) sNode.degree = (sNode.degree || 0) + 1;
      if (tNode) tNode.degree = (tNode.degree || 0) + 1;
      return true;
    };

    const clearAll = () => {
      nodes.length = 0;
      nodesById.clear();
      edges.length = 0;
      edgeKeys.clear();
      clustersById.clear();
      clustersOrder.length = 0;
      expandedClusterIds.clear();
      liveJobNodeIds.clear();
      liveJobEdgeKeys.clear();
      recencySeq = 0;
      nonCoreClusterCounter = 0;
    };

    const seedFromPayload = (payload) => {
      clearAll();
      for (const cl of payload?.swarmClusters ?? []) {
        const clusterRec = ensureCluster({
          id: cl.id,
          label: cl.label,
          kind: cl.kind || 'category',
          dominantCategory: cl.dominantCategory || 'General Purpose',
          dominantSig: cl.dominantSig || 'CPT',
          anchorX: cl.anchorX,
          anchorY: cl.anchorY,
          wellRadius: cl.wellRadius,
        });
        clusterRec.memberCount = Number(cl.memberCount || 0);
        clusterRec.connectedCount = Number(cl.connectedCount || 0);
        clusterRec.hubNodeId = cl.hubNodeId || null;
      }
      for (const n of payload?.nodes ?? []) {
        upsertNode(n, { trackLive: false });
      }
      for (const e of payload?.edges ?? []) {
        addEdge(e, { trackLive: false });
      }
      recomputeConnectedAndHubs();
      return getProjection();
    };

    const beginLiveJob = () => {
      liveJobNodeIds.clear();
      liveJobEdgeKeys.clear();
    };

    const appendBatch = ({ cards = [], links = [] } = {}) => {
      let addedNodes = 0;
      let updatedNodes = 0;
      let addedEdges = 0;
      for (const card of cards) {
        const res = upsertNode(card, { trackLive: true });
        if (res.node) {
          if (res.added) addedNodes += 1;
          else updatedNodes += 1;
        }
      }
      for (const link of links) {
        if (addEdge(link, { trackLive: true })) {
          addedEdges += 1;
        }
      }
      if (addedNodes > 0 || addedEdges > 0) {
        recomputeConnectedAndHubs();
      }
      return {
        addedNodes,
        updatedNodes,
        addedEdges,
        totalNodes: nodes.length,
        totalEdges: edges.length,
      };
    };

    const rollbackLiveJob = () => {
      if (liveJobNodeIds.size === 0 && liveJobEdgeKeys.size === 0) return { removedNodes: 0, removedEdges: 0 };
      let removedNodes = 0;
      let removedEdges = 0;
      for (let i = edges.length - 1; i >= 0; i -= 1) {
        const e = edges[i];
        const key = `${e.source}::${e.target}::${e.relation}::${e.kind}`;
        if (liveJobEdgeKeys.has(key) || liveJobNodeIds.has(e.source) || liveJobNodeIds.has(e.target)) {
          edges.splice(i, 1);
          edgeKeys.delete(key);
          removedEdges += 1;
        }
      }
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        if (liveJobNodeIds.has(nodes[i].id)) {
          nodesById.delete(nodes[i].id);
          nodes.splice(i, 1);
          removedNodes += 1;
        }
      }
      liveJobNodeIds.clear();
      liveJobEdgeKeys.clear();
      recomputeConnectedAndHubs();
      return { removedNodes, removedEdges };
    };

    const expandCluster = (clusterId) => {
      if (!clusterId) return false;
      expandedClusterIds.add(clusterId);
      return true;
    };

    const collapseCluster = (clusterId) => expandedClusterIds.delete(clusterId);

    const toggleCluster = (clusterId) => {
      if (!clusterId) return false;
      if (expandedClusterIds.has(clusterId)) {
        expandedClusterIds.delete(clusterId);
        return false;
      }
      expandedClusterIds.add(clusterId);
      return true;
    };

    const collapseAllClusters = () => {
      expandedClusterIds.clear();
    };

    const getProjection = ({ focusNodeIds = new Set() } = {}) => {
      const selection = selectCappedVisibleNodes(nodes, {
        maxVisibleNodes,
        collapseThreshold,
        expandedClusterIds,
        focusNodeIds,
        maxPerExpandedCluster,
      });
      const visibleEdges = [];
      for (let i = 0; i < edges.length; i += 1) {
        const e = edges[i];
        if (selection.visibleNodeSet.has(e.source) && selection.visibleNodeSet.has(e.target)) {
          visibleEdges.push(e);
        }
      }
      const clusters = clustersOrder.map((cl) => ({
        id: cl.id,
        label: cl.label,
        kind: cl.kind,
        dominantCategory: cl.dominantCategory,
        dominantSig: cl.dominantSig,
        anchorX: cl.anchorX,
        anchorY: cl.anchorY,
        wellRadius: cl.wellRadius,
        memberCount: cl.memberCount,
        connectedCount: cl.connectedCount,
        hubNodeId: cl.hubNodeId,
        expanded: expandedClusterIds.has(cl.id),
      }));
      return {
        ...selection,
        visibleEdges,
        totalEdges: edges.length,
        clusters,
        expandedClusterIds: Array.from(expandedClusterIds),
      };
    };

    return {
      nodes,
      nodesById,
      edges,
      expandedClusterIds,
      seedFromPayload,
      beginLiveJob,
      appendBatch,
      rollbackLiveJob,
      expandCluster,
      collapseCluster,
      toggleCluster,
      collapseAllClusters,
      getProjection,
      clearAll,
    };
  }

  globalThis.OdinLiveGraphModel = {
    DEFAULT_VISIBLE_NODE_CAP,
    CLUSTER_COLLAPSE_THRESHOLD,
    MAX_EXPANDED_CLUSTER_NODES,
    ROOT_ANCHOR_ID,
    slugifyClusterKey,
    clusterKeyForNode,
    computeClusterAnchor,
    computeClusterWellRadius,
    placeNodeInCluster,
    rankNodeImportance,
    selectCappedVisibleNodes,
    createLiveGraphState,
  };
})();
