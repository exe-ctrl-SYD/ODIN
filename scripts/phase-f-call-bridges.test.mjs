// @target: /scripts/phase-f-call-bridges.test.mjs | @lang: javascript | @theory: Phase (f) 5-Level LCA Call Bridges, Conservation, Permeability & Box-Confirmed Callers
// @intent: Verify Stage A1 rollups (conservation at L0-L4, 30 cross-subsystem bridges stored once at LCA, 25 port crossings vs 5 leak tripwires, null-model dense>hub ranking, static exclusion, 600-node brute-force oracle, 2x doubling linearity), min-secrecy/multiplicative-influence permeability, include/ membrane, ops-> declared_unresolved, CONFIG_* guards, Box-confirmed vs partial kernel_sched caller queries, Heimdall zero-leak, and dual-locale 96 MB parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import {
  CallBridgeConservationError,
  NodeBoundaryTable,
  auditCallBridgeConservation,
  computeCallBridgeRollup,
  isSharedMembranePath,
  projectCallBridgeRollupForRole,
} from '../packages/core/dist/index.js';
import {
  CARTRIDGE_CALL_LINKS_PUBLIC_FILENAME,
  CARTRIDGE_CALL_LINKS_SECRET_FILENAME,
  SubsystemCartridgeShelf,
  buildShelfL0Index,
  compileSubsystemCartridge,
  indexRepositoryWithVor,
} from '../packages/core-store-json/dist/index.js';
import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

const rootDir = path.resolve(import.meta.dirname, '..');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;
const mcpPkgUrl = pathToFileURL(path.join(rootDir, 'packages/mcp/dist/index.js')).href;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

async function callTool(mcp, id, name, args) {
  return mcp.router.handleMessage({
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  });
}

function buildTreeNodes(specs) {
  const nodes = [];
  for (const s of specs) {
    for (let fo = 0; fo < s.folders; fo += 1) {
      for (let fi = 0; fi < s.filesPerFolder; fi += 1) {
        for (let fn = 0; fn < s.funcsPerFile; fn += 1) {
          const filePath = `${s.subId}/f${fo}/mod_${fi}.c`;
          const sym = `${s.subId}_f${fo}_m${fi}_fn${fn}`;
          nodes.push({
            nuid: `NUID_${sym}`,
            symbolName: sym,
            filePath,
            subsystemId: s.subId,
            isStatic: false,
            isExported: true,
          });
        }
      }
    }
  }
  return nodes;
}

function bruteForceRollupOracle(nodes, edges) {
  const byNuid = new Map();
  for (const n of nodes) {
    const folder = path.posix.dirname(n.filePath);
    byNuid.set(n.nuid, {
      ...n,
      path: [
        'L0:ODIN-BOX-CART_ROOT',
        `L1:${n.subsystemId}`,
        `L2:${n.subsystemId}:${folder}`,
        `L3:${n.subsystemId}:${n.filePath}`,
        `L4:${n.nuid}`,
      ],
    });
  }
  const levelInternal = [0, 0, 0, 0, 0];
  const levelCrossing = [0, 0, 0, 0, 0];
  const levelLcaBridge = [0, 0, 0, 0, 0];
  const bridgeCounts = new Map();
  let total = 0;
  for (const e of edges) {
    const s = byNuid.get(e.sourceNuid);
    const t = byNuid.get(e.targetNuid);
    if (!s || !t) continue;
    if (t.isStatic && s.path[3] !== t.path[3]) continue;
    let lca = 0;
    for (let d = 0; d < 5; d += 1) {
      if (s.path[d] === t.path[d]) lca = d;
      else break;
    }
    total += 1;
    for (let d = 0; d < 5; d += 1) {
      if (d <= lca) levelInternal[d] += 1;
      else levelCrossing[d] += 1;
    }
    if (lca < 4) {
      levelLcaBridge[lca] += 1;
      const key = `${s.path[lca]}|${s.path[lca + 1]}|${t.path[lca + 1]}`;
      bridgeCounts.set(key, (bridgeCounts.get(key) ?? 0) + 1);
    }
  }
  return { total, levelInternal, levelCrossing, levelLcaBridge, bridgeCounts };
}

test('PhaseF A1: 5-level LCA conservation, 25 port crossings vs 5 leaks, null-model dense>hub, static exclusion, 600-node oracle & 2x linear scaling', () => {
  // 1. Exact Stage A1 fixture: 2 subsystems x 3 folders x 4 files x 10 funcs + 600-function subtree
  const nodes = [
    ...buildTreeNodes([
      { subId: 'sub_a', folders: 3, filesPerFolder: 4, funcsPerFile: 10 },
      { subId: 'sub_b', folders: 3, filesPerFolder: 4, funcsPerFile: 10 },
    ]),
  ];
  const staticA = {
    nuid: 'NUID_STATIC_A',
    symbolName: 'same_static_helper',
    filePath: 'sub_a/f0/mod_0.c',
    subsystemId: 'sub_a',
    isStatic: true,
    isExported: false,
  };
  const staticB = {
    nuid: 'NUID_STATIC_B',
    symbolName: 'same_static_helper',
    filePath: 'sub_b/f0/mod_0.c',
    subsystemId: 'sub_b',
    isStatic: true,
    isExported: false,
  };
  nodes.push(staticA, staticB);

  const subANodes = nodes.filter((n) => n.subsystemId === 'sub_a' && !n.isStatic);
  const subBNodes = nodes.filter((n) => n.subsystemId === 'sub_b' && !n.isStatic);
  const edges = [];

  // 60 edges within files (sub_a f0..f2, 4 files each -> 12 files x 5 edges = 60)
  for (let fo = 0; fo < 3; fo += 1) {
    for (let fi = 0; fi < 4; fi += 1) {
      for (let k = 0; k < 5; k += 1) {
        edges.push({
          sourceNuid: `NUID_sub_a_f${fo}_m${fi}_fn${k}`,
          targetNuid: `NUID_sub_a_f${fo}_m${fi}_fn${k + 1}`,
        });
      }
    }
  }
  // 20 edges across files within same folder
  for (let i = 0; i < 20; i += 1) {
    const fo = i % 3;
    const fiA = i % 2;
    const fiB = fiA + 1;
    edges.push({
      sourceNuid: `NUID_sub_a_f${fo}_m${fiA}_fn${i % 10}`,
      targetNuid: `NUID_sub_a_f${fo}_m${fiB}_fn${(i + 1) % 10}`,
    });
  }
  // 10 edges across folders within same subsystem
  for (let i = 0; i < 10; i += 1) {
    edges.push({
      sourceNuid: `NUID_sub_a_f${i % 3}_m0_fn${i}`,
      targetNuid: `NUID_sub_a_f${(i + 1) % 3}_m0_fn${i}`,
    });
  }
  // 30 edges across subsystems: 25 through declared ksym port, 5 bypassing port (leaks)
  const portSymbols = new Set();
  for (let i = 0; i < 25; i += 1) {
    const tgt = subBNodes[i % 5];
    portSymbols.add(tgt.symbolName);
    edges.push({ sourceNuid: subANodes[i].nuid, targetNuid: tgt.nuid });
  }
  for (let i = 0; i < 5; i += 1) {
    const tgt = subBNodes[10 + i]; // NOT in declared ports
    edges.push({ sourceNuid: subANodes[25 + i].nuid, targetNuid: tgt.nuid });
  }
  // 2 cross-file calls targeting static symbols -> MUST produce 0 bridges
  edges.push({ sourceNuid: subANodes[0].nuid, targetNuid: staticB.nuid });
  edges.push({ sourceNuid: subBNodes[0].nuid, targetNuid: staticA.nuid });

  const rollup = computeCallBridgeRollup(nodes, edges, {
    portsBySubsystem: {
      sub_b: { exportedKsyms: Array.from(portSymbols) },
    },
  });

  assert.equal(rollup.conservationOk, true);
  assert.equal(rollup.totalAccountedEdges, 120);
  assert.equal(rollup.staticCrossFileIgnored, 2);
  assert.equal(rollup.levelStats[0].lcaBridgeEdges, 30);
  assert.equal(rollup.levelStats[1].lcaBridgeEdges, 10);
  assert.equal(rollup.levelStats[2].lcaBridgeEdges, 20);
  assert.equal(rollup.levelStats[3].lcaBridgeEdges, 60);
  for (let d = 0; d < 5; d += 1) {
    assert.equal(rollup.levelStats[d].internalEdges + rollup.levelStats[d].crossingEdges, 120);
  }
  const crossSubBridges = rollup.bridges.filter((b) => b.lcaLevel === 0);
  assert.equal(crossSubBridges.length, 1, '30 cross-subsystem edges stored ONCE at L0 LCA');
  assert.equal(crossSubBridges[0].edgeCount, 30);
  assert.equal(crossSubBridges[0].portCrossingCount, 25);
  assert.equal(crossSubBridges[0].leakCount, 5);
  assert.equal(rollup.leakTripwires.length, 5);
  assert.equal(rollup.leakTripwires.every((t) => t.sourceSubsystem === 'sub_a' && t.targetSubsystem === 'sub_b'), true);
  assert.equal(crossSubBridges[0].influencePermMilli, 300, 'leak permeability (300) caps bridge influence');

  // Verify conservation error fires on tampered rollup
  const tampered = {
    ...rollup,
    levelStats: rollup.levelStats.map((s, idx) => (idx === 0 ? { ...s, internalEdges: s.internalEdges + 1 } : s)),
  };
  assert.throws(() => auditCallBridgeConservation(tampered), CallBridgeConservationError);

  // 2. Null model: dense 15-edge folder pair strictly outranks 100-caller hub
  const nmNodes = [];
  const nmEdges = [];
  // 10 source folders x 10 funcs calling 1 hub folder (100 edges -> hub)
  for (let fo = 0; fo < 10; fo += 1) {
    for (let fn = 0; fn < 10; fn += 1) {
      nmNodes.push({ nuid: `H_SRC_${fo}_${fn}`, symbolName: `hs_${fo}_${fn}`, filePath: `nm/s${fo}/a.c`, subsystemId: 'nm' });
      nmEdges.push({ sourceNuid: `H_SRC_${fo}_${fn}`, targetNuid: 'H_HUB_0' });
    }
  }
  nmNodes.push({ nuid: 'H_HUB_0', symbolName: 'hub_fn', filePath: 'nm/hub/h.c', subsystemId: 'nm' });
  // Dense pair: folder dense_a (15 funcs) -> folder dense_b (15 funcs), all 15 edges dedicated
  for (let i = 0; i < 15; i += 1) {
    nmNodes.push({ nuid: `D_A_${i}`, symbolName: `da_${i}`, filePath: 'nm/dense_a/a.c', subsystemId: 'nm' });
    nmNodes.push({ nuid: `D_B_${i}`, symbolName: `db_${i}`, filePath: 'nm/dense_b/b.c', subsystemId: 'nm' });
    nmEdges.push({ sourceNuid: `D_A_${i}`, targetNuid: `D_B_${i}` });
  }
  const nmRollup = computeCallBridgeRollup(nmNodes, nmEdges);
  const denseBridge = nmRollup.bridges.find((b) => b.sourceBoxId.includes('dense_a') && b.targetBoxId.includes('dense_b'));
  const hubBridges = nmRollup.bridges.filter((b) => b.targetBoxId.includes('nm/hub'));
  assert.ok(denseBridge);
  assert.equal(hubBridges.length, 10);
  assert.ok(
    denseBridge.rankScoreMilli > Math.max(...hubBridges.map((h) => h.rankScoreMilli)),
    `Expected dense pair (${denseBridge.rankScoreMilli}) to outrank every hub bridge (${Math.max(...hubBridges.map((h) => h.rankScoreMilli))})`,
  );

  // 3. 600-function subtree rollup equals independent brute-force oracle
  const bigNodes = buildTreeNodes([{ subId: 'sub_big', folders: 6, filesPerFolder: 10, funcsPerFile: 10 }]);
  const bigEdges = [];
  for (let i = 0; i < bigNodes.length; i += 1) {
    bigEdges.push({ sourceNuid: bigNodes[i].nuid, targetNuid: bigNodes[(i + 1) % bigNodes.length].nuid });
    bigEdges.push({ sourceNuid: bigNodes[i].nuid, targetNuid: bigNodes[(i + 17) % bigNodes.length].nuid });
    bigEdges.push({ sourceNuid: bigNodes[i].nuid, targetNuid: bigNodes[(i + 113) % bigNodes.length].nuid });
  }
  const bigRollup = computeCallBridgeRollup(bigNodes, bigEdges);
  const oracle = bruteForceRollupOracle(bigNodes, bigEdges);
  assert.equal(bigRollup.totalAccountedEdges, oracle.total);
  for (let d = 0; d < 5; d += 1) {
    assert.equal(bigRollup.levelStats[d].internalEdges, oracle.levelInternal[d]);
    assert.equal(bigRollup.levelStats[d].crossingEdges, oracle.levelCrossing[d]);
    assert.equal(bigRollup.levelStats[d].lcaBridgeEdges, oracle.levelLcaBridge[d]);
  }
  assert.equal(bigRollup.bridges.length, oracle.bridgeCounts.size);
  for (const b of bigRollup.bridges) {
    assert.equal(b.edgeCount, oracle.bridgeCounts.get(b.pairKey));
  }

  // 4. 2x doubling scaling benchmark (7 interleaved s1/s2 rounds after 2 warmups, p25)
  const makeScaleFixture = (folders) => {
    const ns = buildTreeNodes([{ subId: 'perf', folders, filesPerFolder: 10, funcsPerFile: 10 }]);
    const es = [];
    for (let i = 0; i < ns.length; i += 1) {
      es.push({ sourceNuid: ns[i].nuid, targetNuid: ns[(i + 3) % ns.length].nuid });
      es.push({ sourceNuid: ns[i].nuid, targetNuid: ns[(i + 29) % ns.length].nuid });
      es.push({ sourceNuid: ns[i].nuid, targetNuid: ns[(i + 197) % ns.length].nuid });
    }
    return { ns, es };
  };
  const s1 = makeScaleFixture(40); // 4,000 nodes, 12,000 edges
  const s2 = makeScaleFixture(80); // 8,000 nodes, 24,000 edges
  const benchOpts = { includeVisibleProjection: false };
  for (let w = 0; w < 2; w += 1) {
    computeCallBridgeRollup(s1.ns, s1.es, benchOpts);
    computeCallBridgeRollup(s2.ns, s2.es, benchOpts);
  }
  const t1Samples = [];
  const t2Samples = [];
  for (let r = 0; r < 7; r += 1) {
    let t0 = performance.now();
    computeCallBridgeRollup(s1.ns, s1.es, benchOpts);
    t1Samples.push(performance.now() - t0);
    t0 = performance.now();
    computeCallBridgeRollup(s2.ns, s2.es, benchOpts);
    t2Samples.push(performance.now() - t0);
  }
  t1Samples.sort((a, b) => a - b);
  t2Samples.sort((a, b) => a - b);
  const t1 = t1Samples[1];
  const t2 = t2Samples[1];
  const ratio = t2 / Math.max(0.01, t1);
  assert.ok(
    ratio >= 1.6 && ratio <= 2.4,
    `Expected ~2x scaling (±20%) on doubling tree (t1=${t1.toFixed(2)}ms, t2=${t2.toFixed(2)}ms, ratio=${ratio.toFixed(2)}x)`,
  );
});

test('PhaseF #2: min secrecy permeability (seal wins), multiplicative influence, and zero leaked sealed counts', () => {
  const bTable = new NodeBoundaryTable();
  bTable.setBoundary(1, { state: 'open', epistemicPermMilli: 1000, causalPermMilli: 800, kineticPermMilli: 1000, physicalPermMilli: 1000, clearance: 'public' });
  bTable.setBoundary(2, { state: 'open', epistemicPermMilli: 1000, causalPermMilli: 1000, kineticPermMilli: 1000, physicalPermMilli: 1000, clearance: 'public' });
  bTable.setBoundary(3, { state: 'sealed', epistemicPermMilli: 0, causalPermMilli: 0, kineticPermMilli: 0, physicalPermMilli: 0, clearance: 'author-only' });

  const nodes = [
    { nuid: 'A_OPEN', symbolName: 'caller_semi', filePath: 'sub_a/a.c', subsystemId: 'sub_a', boundaryNodeId: 1 },
    { nuid: 'B_PORT', symbolName: 'api_port', filePath: 'sub_b/b.c', subsystemId: 'sub_b', boundaryNodeId: 2 },
    { nuid: 'B_LEAK', symbolName: 'priv_fn', filePath: 'sub_b/priv.c', subsystemId: 'sub_b', boundaryNodeId: 2 },
    { nuid: 'B_SEAL', symbolName: 'secret_fn', filePath: 'sub_b/sec.c', subsystemId: 'sub_b', boundaryNodeId: 3 },
  ];
  const edges = [
    { sourceNuid: 'A_OPEN', targetNuid: 'B_PORT' },
    { sourceNuid: 'A_OPEN', targetNuid: 'B_LEAK' },
    { sourceNuid: 'A_OPEN', targetNuid: 'B_SEAL' },
  ];
  const full = computeCallBridgeRollup(nodes, edges, {
    boundaryTable: bTable,
    portsBySubsystem: { sub_b: { exportedKsyms: ['api_port'] } },
  });
  const ext = projectCallBridgeRollupForRole(full, 'external');
  assert.equal(full.totalAccountedEdges, 3);
  assert.equal(full.bridges[0].secretEdgeCount, 1);
  assert.equal(full.bridges[0].minSecrecyPermMilli, 0);
  assert.equal(full.bridges[0].influencePermMilli, 0);

  // Check single-edge semi-permeable port call multiplicative influence: trunc(800 * 900 / 1000) = 720
  const portOnly = computeCallBridgeRollup(nodes, [edges[0]], {
    boundaryTable: bTable,
    portsBySubsystem: { sub_b: { exportedKsyms: ['api_port'] } },
  });
  assert.equal(portOnly.bridges[0].influencePermMilli, 720);
  assert.equal(portOnly.bridges[0].minSecrecyPermMilli, 1000);

  // External projection hides all sealed edges, secret tripwires, and sealed counts
  assert.equal(ext.totalAccountedEdges, 2);
  assert.equal(ext.bridges[0].secretEdgeCount, 0);
  assert.equal(ext.bridges[0].edgeCount, 2);
  assert.equal(ext.leakTripwires.every((t) => !t.isSecret && t.targetSymbol !== 'secret_fn'), true);
  assert.doesNotThrow(() => auditCallBridgeConservation(ext));
});

test('PhaseF #3: include/ shared membrane, ops-> declared_unresolved, CONFIG_* guards, and static isolation via Vör', () => {
  assert.equal(isSharedMembranePath('include/linux/sched.h'), true);
  assert.equal(isSharedMembranePath('arch/x86/include/asm/io.h'), true);
  assert.equal(isSharedMembranePath('kernel/sched/core.c'), false);

  const repo = makeTempDir('odin-pf-vor-repo-');
  const cartDir = makeTempDir('odin-pf-vor-cart-');
  try {
    writeFile(
      path.join(repo, 'include/linux/demo_api.h'),
      `#ifndef _DEMO_API_H\n#define _DEMO_API_H\nstatic inline int demo_api_helper(int x) { return x + 1; }\n#endif\n`,
    );
    writeFile(
      path.join(repo, 'drivers/net/helper.c'),
      `int net_smt_helper(int x) { return x * 2; }\n`,
    );
    writeFile(
      path.join(repo, 'drivers/net/drv.c'),
      `#include <linux/demo_api.h>\nstatic int local_fn(void) { return 1; }\nint drv_start(struct dev *d) {\n  int r = demo_api_helper(local_fn());\n#ifdef CONFIG_SCHED_SMT\n  r += sched_tick(r) + net_smt_helper(r);\n#endif\n  return d->ops->probe(d) + r;\n}\n`,
    );
    writeFile(
      path.join(repo, 'kernel/sched/tick.c'),
      `static int local_fn(void) { return 2; }\nint sched_tick(int x) { return x + local_fn(); }\nEXPORT_SYMBOL_GPL(sched_tick);\nint probe(void) { return 99; }\n`,
    );

    // Direct Vör check: CONFIG_SCHED_SMT guard + ops->probe declared unresolved (NOT direct call to probe)
    const vor = indexRepositoryWithVor({
      repoRoot: repo,
      includeRoots: ['drivers/net', 'kernel/sched'],
      followIncludes: true,
      skipEngine: true,
      skipArena: true,
    });
    const drvCard = vor.cards.find((c) => c.fields?.symbol_name === 'drv_start');
    assert.ok(drvCard);
    assert.deepEqual(drvCard.fields?.ops_calls_unresolved, ['d->ops->probe']);
    const tickLink = vor.links.find((l) => {
      if (l.relationshipType !== 'calls') return false;
      const src = vor.cards.find((c) => c.nuid === l.sourceNuid);
      const tgt = vor.cards.find((c) => c.nuid === l.targetNuid);
      return src?.fields?.symbol_name === 'drv_start' && tgt?.fields?.symbol_name === 'sched_tick';
    });
    assert.ok(tickLink, 'expected drv_start -> sched_tick calls link');
    assert.deepEqual(tickLink.configGuards, ['CONFIG_SCHED_SMT']);
    const falseProbeLink = vor.links.find((l) => {
      if (l.relationshipType !== 'calls') return false;
      const src = vor.cards.find((c) => c.nuid === l.sourceNuid);
      const tgt = vor.cards.find((c) => c.nuid === l.targetNuid);
      return src?.fields?.symbol_name === 'drv_start' && tgt?.fields?.symbol_name === 'probe';
    });
    assert.equal(falseProbeLink, undefined, 'd->ops->probe must NOT resolve as a direct call to probe()');

    // Compile cartridges & verify buildCallBridgeRollup
    compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'drivers_net',
      outDir: cartDir,
      includeRoots: ['drivers/net'],
      followIncludes: true,
    });
    compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'kernel_sched',
      outDir: cartDir,
      includeRoots: ['kernel/sched'],
      followIncludes: false,
    });
    buildShelfL0Index(cartDir);

    const shelf = new SubsystemCartridgeShelf(cartDir);
    try {
      const rollup = shelf.buildCallBridgeRollup({ role: 'creator' });
      assert.equal(rollup.conservationOk, true);
      assert.ok(
        rollup.boxRollups.some((b) => b.boxId === 'L1:include' && b.isMembrane === true),
        'include/ headers must map to shared membrane Box L1:include',
      );
      assert.equal(
        rollup.leakTripwires.some((t) => t.targetSubsystem === 'include'),
        false,
        'calls into include/ shared membrane must NOT be flagged as leaks',
      );
      assert.ok(
        rollup.declaredUnresolvedOpsCalls.some((o) => o.opsSlot === 'd->ops->probe' && o.sourceSymbol === 'drv_start'),
        'd->ops->probe must be reported as declared unresolved ops call',
      );
      assert.ok(
        rollup.bridges.some((b) => b.configGuards.includes('CONFIG_SCHED_SMT')),
        'CONFIG_SCHED_SMT guard must survive cartridge persistence into bridge rollup',
      );
    } finally {
      shelf.closeAll();
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
  }
});

test('PhaseF #4: kernel_sched Box-confirmed vs partial caller queries, Heimdall secrecy, and dual-locale 96 MB parity', async () => {
  const repo = makeTempDir('odin-pf-sched-repo-');
  const dataDir = makeTempDir('odin-pf-sched-data-');
  const cartDir = path.join(dataDir, 'cartridges');
  try {
    writeFile(
      path.join(repo, 'kernel/sched/core.c'),
      `int try_to_wake_up(int p) {\n  return p + 1;\n}\nEXPORT_SYMBOL_GPL(try_to_wake_up);\n`,
    );
    writeFile(
      path.join(repo, 'kernel/sched/fair.c'),
      `int fair_enqueue(int p) {\n#ifdef CONFIG_SCHED_SMT\n  return try_to_wake_up(p);\n#endif\n  return p;\n}\n`,
    );
    writeFile(
      path.join(repo, 'kernel/sched/secret_key.c'),
      `int sched_secret_wake(int p) {\n  return try_to_wake_up(p);\n}\n`,
    );

    compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'kernel_sched',
      outDir: cartDir,
      includeRoots: ['kernel/sched'],
      followIncludes: false,
      sealedPaths: ['kernel/sched/secret_key.c'],
    });
    buildShelfL0Index(cartDir);

    assert.equal(fs.existsSync(path.join(cartDir, 'kernel_sched', CARTRIDGE_CALL_LINKS_PUBLIC_FILENAME)), true);
    assert.equal(fs.existsSync(path.join(cartDir, 'kernel_sched', CARTRIDGE_CALL_LINKS_SECRET_FILENAME)), true);

    // 1. External observer: sees fair_enqueue [Box-confirmed], zero sealed callers
    const extSession = createHeadlessOdinSession({
      dataRootDir: dataDir,
      security: { maxRole: 'external', defaultObserver: 'outsider:ext', readOnly: true, profile: 'full', crucibleOptOut: true },
    });
    try {
      const mcp = createOdinMcpServer(extSession);
      const askExt = await callTool(mcp, 1, 'odin_huginn', {
        action: 'ask',
        query: 'who calls try_to_wake_up',
      });
      const askData = askExt?.result?.structuredContent;
      assert.equal(askData?.ok, true);
      assert.equal(askData?.answerLabel, 'Box-confirmed');
      assert.equal(askData?.partial, false);
      assert.deepEqual(askData?.callers?.map((c) => c.callerSymbol), ['fair_enqueue']);
      assert.deepEqual(askData?.callers?.[0]?.configGuards, ['CONFIG_SCHED_SMT']);
      assert.equal(JSON.stringify(askData).includes('secret'), false, 'external must not see sealed caller');

      const relExt = await callTool(mcp, 2, 'odin_huginn', {
        action: 'relations',
        entity: 'try_to_wake_up',
        directionMode: 'incoming',
      });
      const relData = relExt?.result?.structuredContent;
      assert.equal(relData?.ok, true);
      assert.equal(relData?.answerLabel, 'Box-confirmed');
      assert.equal(relData?.graphCompleteness, 'box_confirmed');
      assert.ok(relData?.relations?.some((r) => r.arrow.includes('fair_enqueue') && r.confirmation === 'Box-confirmed'));
      assert.equal(JSON.stringify(relData).includes('sched_secret_wake'), false);
    } finally {
      extSession.close();
    }

    // 2. Creator observer: sees both fair_enqueue and sched_secret_wake [Box-confirmed]
    const creatorSession = createHeadlessOdinSession({
      dataRootDir: dataDir,
      security: { maxRole: 'creator', defaultObserver: 'creator:syd', readOnly: true, profile: 'full', crucibleOptOut: true },
    });
    try {
      const mcp = createOdinMcpServer(creatorSession);
      const askCreator = await callTool(mcp, 3, 'odin_huginn', {
        action: 'ask',
        query: 'who calls try_to_wake_up',
      });
      const askData = askCreator?.result?.structuredContent;
      assert.equal(askData?.answerLabel, 'Box-confirmed');
      assert.deepEqual(
        askData?.callers?.map((c) => c.callerSymbol).sort(),
        ['fair_enqueue', 'sched_secret_wake'],
      );
    } finally {
      creatorSession.close();
    }

    // 3. Legacy cartridge without call-links.*.jsonl -> fallback to calls_preview labelled "partial"
    const pubCallLinksPath = path.join(cartDir, 'kernel_sched', CARTRIDGE_CALL_LINKS_PUBLIC_FILENAME);
    const secCallLinksPath = path.join(cartDir, 'kernel_sched', CARTRIDGE_CALL_LINKS_SECRET_FILENAME);
    const pubBackup = fs.readFileSync(pubCallLinksPath, 'utf8');
    fs.unlinkSync(pubCallLinksPath);
    fs.unlinkSync(secCallLinksPath);
    const legacyShelf = new SubsystemCartridgeShelf(cartDir);
    try {
      const legacyRes = legacyShelf.queryCallers('try_to_wake_up', { role: 'external' });
      assert.equal(legacyRes.answerLabel, 'partial');
      assert.equal(legacyRes.partial, true);
      assert.equal(legacyRes.graphCompleteness, 'partial_calls_preview');
      assert.ok(legacyRes.callers.some((c) => c.callerSymbol === 'fair_enqueue' && c.confirmation === 'partial'));
    } finally {
      legacyShelf.closeAll();
    }
    fs.writeFileSync(pubCallLinksPath, pubBackup, 'utf8');

    // 4. Dual-locale byte parity under 96 MB heap cap
    const runLocale = (locale) => {
      const outDir = makeTempDir(`odin-pf-loc-${locale.slice(0, 2)}-`);
      try {
        const script = `
          import fs from 'node:fs';
          import path from 'node:path';
          import { compileSubsystemCartridge, buildShelfL0Index, SubsystemCartridgeShelf } from ${JSON.stringify(storePkgUrl)};
          import { createHeadlessOdinSession, createOdinMcpServer } from ${JSON.stringify(mcpPkgUrl)};
          const cartDir = path.join(${JSON.stringify(outDir)}, 'cartridges');
          compileSubsystemCartridge({
            repoRoot: ${JSON.stringify(repo)},
            subsystemId: 'kernel_sched',
            outDir: cartDir,
            includeRoots: ['kernel/sched'],
            followIncludes: false,
            sealedPaths: ['kernel/sched/secret_key.c'],
          });
          buildShelfL0Index(cartDir);
          const shelf = new SubsystemCartridgeShelf(cartDir);
          const rollup = shelf.buildCallBridgeRollup({ role: 'external' });
          shelf.closeAll();
          const callLinks = fs.readFileSync(path.join(cartDir, 'kernel_sched', 'call-links.public.jsonl'), 'utf8');
          const session = createHeadlessOdinSession({
            dataRootDir: ${JSON.stringify(outDir)},
            security: { maxRole: 'external', defaultObserver: 'outsider:ext', readOnly: true, profile: 'full', crucibleOptOut: true },
          });
          const mcp = createOdinMcpServer(session);
          const ask = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'odin_huginn', arguments: { action: 'ask', query: 'who calls try_to_wake_up' } } });
          session.close();
          process.stdout.write(JSON.stringify({ callLinks, rollup, ask: ask?.result?.structuredContent }));
        `;
        return execFileSync(
          process.execPath,
          ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
          { encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
        );
      } finally {
        fs.rmSync(outDir, { recursive: true, force: true });
      }
    };
    const outC = runLocale('C');
    const outTr = runLocale('tr_TR.UTF-8');
    assert.equal(outC, outTr, 'Phase (f) call-links, rollup, and MCP caller output must be byte-identical across C and tr_TR.UTF-8');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('PhaseF #5a: cross-cartridge port crossing, leak tripwire, static exclusion, ksym disambiguation, ambiguity count, and sealed caller isolation', () => {
  const repo = makeTempDir('odin-pf5a-repo-');
  const cartDir = makeTempDir('odin-pf5a-cart-');
  try {
    writeFile(
      path.join(repo, 'sub_a/caller.c'),
      [
        'static int sub_a_static_caller(int x) {',
        '  return sub_b_exported(x);',
        '}',
        'int sub_a_main(int x) {',
        '  return sub_a_static_caller(x) + sub_b_internal(x) + same_static_fn(x) + shared_ksym_fn(x) + ambiguous_fn(x);',
        '}',
      ].join('\n') + '\n',
    );
    writeFile(
      path.join(repo, 'sub_a/secret_caller.c'),
      'int sub_a_secret_entry(int x) { return sub_b_exported(x); }\n',
    );
    writeFile(
      path.join(repo, 'sub_b/target.c'),
      [
        'int sub_b_exported(int x) { return x + 1; }',
        'EXPORT_SYMBOL_GPL(sub_b_exported);',
        'int sub_b_internal(int x) { return x + 2; }',
        'static int same_static_fn(int x) { return x + 3; }',
        'int shared_ksym_fn(int x) { return x + 4; }',
        'EXPORT_SYMBOL_GPL(shared_ksym_fn);',
        'int ambiguous_fn(int x) { return x + 5; }',
      ].join('\n') + '\n',
    );
    writeFile(
      path.join(repo, 'sub_c/other.c'),
      [
        'int shared_ksym_fn(int x) { return x + 10; }',
        'int ambiguous_fn(int x) { return x + 20; }',
      ].join('\n') + '\n',
    );

    compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'sub_a',
      outDir: cartDir,
      includeRoots: ['sub_a'],
      followIncludes: false,
      sealedPaths: ['sub_a/secret_caller.c'],
    });
    compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'sub_b',
      outDir: cartDir,
      includeRoots: ['sub_b'],
      followIncludes: false,
    });
    compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'sub_c',
      outDir: cartDir,
      includeRoots: ['sub_c'],
      followIncludes: false,
    });
    buildShelfL0Index(cartDir);

    const shelf = new SubsystemCartridgeShelf(cartDir);
    try {
      const creatorRollup = shelf.buildCallBridgeRollup({ role: 'creator' });
      assert.equal(creatorRollup.conservationOk, true);
      const abCreator = creatorRollup.bridges.find(
        (b) => b.lcaLevel === 0 && b.sourceBoxId === 'L1:sub_a' && b.targetBoxId === 'L1:sub_b',
      );
      assert.ok(abCreator, 'Expected real cross-cartridge L0 bridge L1:sub_a -> L1:sub_b');
      // 1 static->sub_b_exported + 1 secret->sub_b_exported + 1 main->shared_ksym_fn (ksym winner sub_b) = 3 port crossings
      // 1 main->sub_b_internal = 1 leak
      assert.equal(abCreator.portCrossingCount, 3, `Expected 3 port crossings, got ${abCreator.portCrossingCount}`);
      assert.equal(abCreator.leakCount, 1, `Expected 1 leak, got ${abCreator.leakCount}`);
      assert.equal(abCreator.secretEdgeCount, 1, 'Creator must see sealed cross-cartridge caller');
      assert.equal(
        creatorRollup.bridges.some((b) => b.lcaLevel === 0 && b.targetBoxId === 'L1:sub_c'),
        false,
        'shared_ksym_fn must resolve to single exportedKsyms producer sub_b, not sub_c',
      );
      assert.equal(creatorRollup.ambiguousExternalCalls, 1, 'ambiguous_fn must be counted as unresolved ambiguous');
      assert.ok(
        creatorRollup.leakTripwires.some(
          (t) => t.sourceSubsystem === 'sub_a' && t.targetSubsystem === 'sub_b' && t.targetSymbol === 'sub_b_internal',
        ),
        'Non-exported sub_b_internal must be flagged as a leak tripwire',
      );
      assert.equal(
        creatorRollup.leakTripwires.some((t) => t.targetSymbol === 'same_static_fn'),
        false,
        'same_static_fn must NEVER create a cross-cartridge bridge or leak',
      );

      const extRollup = shelf.buildCallBridgeRollup({ role: 'external' });
      assert.equal(extRollup.conservationOk, true);
      const abExt = extRollup.bridges.find(
        (b) => b.lcaLevel === 0 && b.sourceBoxId === 'L1:sub_a' && b.targetBoxId === 'L1:sub_b',
      );
      assert.ok(abExt);
      assert.equal(abExt.portCrossingCount, 2, 'External must NOT see sealed caller crossing');
      assert.equal(abExt.secretEdgeCount, 0, 'External must see zero sealed edge counts');
      assert.equal(abExt.isSecretOnly, false);
      assert.equal(abExt.leakCount, 1);
      const extJson = JSON.stringify(extRollup);
      assert.equal(extJson.includes('sub_a_secret_entry'), false, 'External rollup must not leak secret symbol name');
      assert.equal(extJson.includes('secret_caller'), false, 'External rollup must not leak secret file name');
    } finally {
      shelf.closeAll();
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(cartDir, { recursive: true, force: true });
  }
});

test('PhaseF #5b: 5-subsystem ~60k-symbol / ~38k-bridge shelf stays under 96 MB without --expose-gc with cross-cartridge bridges and dual-locale parity', () => {
  const cartDir = makeTempDir('odin-pf5b-shelf-');
  try {
    const subs = ['kernel_sched', 'mm', 'block', 'fs', 'kernel_rcu'];
    const foldersPerSub = 10;
    const filesPerFolder = 12;
    const symsPerFile = 100; // 120 * 100 = 12,000 symbols/sub -> 60,000 symbols total

    const exportBySub = {
      kernel_sched: ['schedule', 'try_to_wake_up'],
      mm: ['kmalloc', 'alloc_pages'],
      block: ['submit_bio'],
      fs: ['vfs_read'],
      kernel_rcu: ['rcu_read_lock'],
    };

    for (let sIdx = 0; sIdx < subs.length; sIdx += 1) {
      const subId = subs[sIdx];
      const subDir = path.join(cartDir, subId);
      fs.mkdirSync(subDir, { recursive: true });
      const symbolsObj = {};
      const filesArr = [];
      const pubLines = [];
      const secLines = [];
      let totalSyms = 0;

      // Cross-cartridge targets at known Nuids inside file 0
      const exported = exportBySub[subId];
      for (let fo = 0; fo < foldersPerSub; fo += 1) {
        for (let fi = 0; fi < filesPerFolder; fi += 1) {
          const fp = `${subId}/d${fo}/m${fi}.c`;
          const fNuid = `ODIN-MOD-AST_${subId}_${fo}_${fi}`;
          filesArr.push({ filePath: fp, nuid: fNuid, shard: 'public' });
          let prevNuid = '';
          for (let k = 0; k < symsPerFile; k += 1) {
            const symIdx = fo * filesPerFolder * symsPerFile + fi * symsPerFile + k;
            const symName =
              fo === 0 && fi === 0 && k < exported.length
                ? exported[k]
                : fo === 0 && fi === 0 && k === 99
                  ? `${subId}_priv_target`
                  : fo === 0 && fi === 0 && k === 98
                    ? `${subId}_static_only`
                    : `${subId}_fn_${symIdx}`;
            const isStatic = symName === `${subId}_static_only`;
            const isSecret = fo === 9 && fi === 11 && k === 99;
            const shard = isSecret ? 'secret' : 'public';
            const nuid = `ODIN-TEC-SYM_${subId}_${symIdx}`;
            symbolsObj[symName] = [
              {
                nuid,
                filePath: fp,
                shard,
                ...(isStatic ? { isStatic: true } : {}),
              },
            ];
            totalSyms += 1;

            // Intra-cartridge edges producing ~38k+ bridges across 5 subsystems:
            // connect every k>=1 to previous symbol in file or cross-file to create L2/L3/L4 bridges.
            if (prevNuid && k <= 63) {
              if (isSecret) {
                secLines.push(JSON.stringify([nuid, prevNuid, 'calls']));
              } else {
                pubLines.push(JSON.stringify([nuid, prevNuid, 'calls']));
              }
            }
            if (k === 10 && fi > 0) {
              const prevFileSym = fo * filesPerFolder * symsPerFile + (fi - 1) * symsPerFile + 10;
              pubLines.push(JSON.stringify([nuid, `ODIN-TEC-SYM_${subId}_${prevFileSym}`, 'calls']));
            }
            if (k === 20 && fo > 0) {
              const prevFolderSym = (fo - 1) * filesPerFolder * symsPerFile + fi * symsPerFile + 20;
              pubLines.push(JSON.stringify([nuid, `ODIN-TEC-SYM_${subId}_${prevFolderSym}`, 'calls']));
            }
            if (isSecret) {
              // Sealed caller calls exported function in another subsystem
              secLines.push(JSON.stringify([nuid, exported[0] === 'schedule' ? 'kmalloc' : 'schedule', 'ext_call']));
            }
            prevNuid = nuid;
          }
        }
      }

      // Add real cross-cartridge ext_call links (port crossings, leaks, and static target attempts)
      const callerA = `ODIN-TEC-SYM_${subId}_5`;
      if (subId === 'mm') {
        pubLines.push(JSON.stringify([callerA, 'schedule', 'ext_call']));
        pubLines.push(JSON.stringify([callerA, 'kernel_sched_priv_target', 'ext_call']));
        pubLines.push(JSON.stringify([callerA, 'kernel_sched_static_only', 'ext_call']));
      } else if (subId === 'block') {
        pubLines.push(JSON.stringify([callerA, 'kmalloc', 'ext_call']));
      } else if (subId === 'fs') {
        pubLines.push(JSON.stringify([callerA, 'alloc_pages', 'ext_call']));
      } else if (subId === 'kernel_rcu') {
        pubLines.push(JSON.stringify([callerA, 'try_to_wake_up', 'ext_call']));
      }

      const catalog = {
        version: 1,
        subsystemId: subId,
        scope: subId,
        includeRoots: [subId],
        fileCount: filesArr.length,
        symbolCount: totalSyms,
        cardCount: filesArr.length + totalSyms,
        linkCount: totalSyms + pubLines.length + secLines.length,
        shardCounts: { public: filesArr.length + totalSyms - 1, guild: 0, secret: 1 },
        shardBytes: { public: 0, guild: 0, secret: 0 },
        exportedKsyms: exported,
        consumedKsyms: [],
        kconfigSymbols: [],
        syscalls: [],
        uapiEndpoints: [],
        opsTables: [],
        files: filesArr,
        symbols: symbolsObj,
        indexStatus: 'INDEXED',
      };
      fs.writeFileSync(path.join(subDir, 'cartridge-catalog.json'), `${JSON.stringify(catalog)}\n`, 'utf8');
      fs.writeFileSync(path.join(subDir, 'manifest.json'), JSON.stringify({ version: 1, magic: 'ODROM001', shardCounts: catalog.shardCounts, beaconsByShard: { public: [], guild: [], secret: [] }, crossingsByShard: { public: [], guild: [], secret: [] } }), 'utf8');
      fs.writeFileSync(path.join(subDir, CARTRIDGE_CALL_LINKS_PUBLIC_FILENAME), `${pubLines.join('\n')}\n`, 'utf8');
      if (secLines.length > 0) {
        fs.writeFileSync(path.join(subDir, CARTRIDGE_CALL_LINKS_SECRET_FILENAME), `${secLines.join('\n')}\n`, 'utf8');
      }
    }

    const runRole = (locale, role) => {
      const script = `
        import assert from 'node:assert/strict';
        import { SubsystemCartridgeShelf } from ${JSON.stringify(storePkgUrl)};
        const shelf = new SubsystemCartridgeShelf(${JSON.stringify(cartDir)});
        const r = shelf.buildCallBridgeRollup({ role: ${JSON.stringify(role)} });
        shelf.closeAll();
        assert.equal(r.conservationOk, true);
        assert.ok(r.totalAccountedEdges >= 35000, 'totalAccountedEdges=' + r.totalAccountedEdges);
        const l0 = r.bridges.filter((b) => b.lcaLevel === 0);
        const pairs = l0.map((b) => b.sourceBoxId + '->' + b.targetBoxId).sort();
        for (const expected of ['L1:block->L1:mm', 'L1:fs->L1:mm', 'L1:kernel_rcu->L1:kernel_sched', 'L1:mm->L1:kernel_sched']) {
          assert.ok(pairs.includes(expected), 'missing cross-cartridge L0 bridge ' + expected + ' in ' + pairs.join(','));
        }
        assert.equal(r.leakTripwires.some((t) => t.targetSymbol === 'kernel_sched_static_only'), false);
        assert.ok(r.leakTripwires.some((t) => t.targetSymbol === 'kernel_sched_priv_target'));
        const secretEdges = l0.reduce((sum, b) => sum + b.secretEdgeCount, 0);
        if (${JSON.stringify(role)} === 'external') {
          assert.equal(secretEdges, 0, 'external must see 0 secret edges');
        } else {
          assert.ok(secretEdges >= 1, 'creator must see secret cross-cartridge edges');
        }
        process.stdout.write(JSON.stringify({
          totalAccountedEdges: r.totalAccountedEdges,
          levelStats: r.levelStats,
          l0,
          leakCount: r.leakTripwires.length,
          bridgeCount: r.bridges.length,
          heapMb: Math.round((process.memoryUsage().heapUsed / 1048576) * 10) / 10,
        }));
      `;
      return execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
        { encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
      );
    };

    const creatorC = JSON.parse(runRole('C', 'creator'));
    const creatorTr = JSON.parse(runRole('tr_TR.UTF-8', 'creator'));
    const extC = JSON.parse(runRole('C', 'external'));
    const extTr = JSON.parse(runRole('tr_TR.UTF-8', 'external'));

    assert.ok(creatorC.heapMb < 85, `creatorC heapMb=${creatorC.heapMb} must be < 85 MB`);
    assert.ok(creatorTr.heapMb < 85, `creatorTr heapMb=${creatorTr.heapMb} must be < 85 MB`);
    assert.ok(extC.heapMb < 85, `extC heapMb=${extC.heapMb} must be < 85 MB`);
    assert.ok(extTr.heapMb < 85, `extTr heapMb=${extTr.heapMb} must be < 85 MB`);

    const stripHeap = (obj) => {
      const { heapMb: _h, ...rest } = obj;
      return rest;
    };
    assert.deepEqual(stripHeap(creatorC), stripHeap(creatorTr), 'creator 60k rollup must match across C and tr_TR.UTF-8');
    assert.deepEqual(stripHeap(extC), stripHeap(extTr), 'external 60k rollup must match across C and tr_TR.UTF-8');
  } finally {
    fs.rmSync(cartDir, { recursive: true, force: true });
  }
});
