// @target: /scripts/wave-d-yggdrasil-recursive-tree.test.mjs [new file] | @lang: javascript | @theory: Wave D Recursive Yggdrasil Container Tree & Envelope Non-Interference
// @intent: Verify D1 (recursive ContainerNode + deterministic parentContainerId + propagateContainerRollups), D2 (promoted Box container nodes with Heimdall zero-leak), D3 (recursive sub-cartridge nesting + CARTRIDGE_CONTAINER_CYCLE fail-closed rejection), D4 (structural sibling Envelope blocking, clearance-checked LCA seams, OsmoticBleedSystem isolation, and Valkyrie fork containment), legacy compatibility, and dual-locale byte parity under 96 MB heap.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  CognitiveSymbolTable,
  EventBus,
  FractalTopologyIndex,
  NodeBoundaryTable,
  OsmoticBleedSystem,
  WorldRegistry,
  canCrossContainerEnvelopes,
  createEngine,
  defaultPermsForBoundaryState,
  extractCognitiveNode,
  extractUniversalContainer,
  findLowestCommonAncestor,
  fromLegacyUniversalContainer,
  propagateContainerRollups,
  resolveDeterministicParentContainerId,
  toLegacyUniversalContainer,
  validateContainerTreeAcyclic,
} from '../packages/core/dist/index.js';
import {
  CARTRIDGE_BOXES_FILENAME,
  CARTRIDGE_STACK_MANIFEST_FILENAME,
  ShelfL0Error,
  compileSubsystemCartridge,
  loadCartridgeBoxNodes,
  loadCartridgeStackTree,
} from '../packages/core-store-json/dist/index.js';
import {
  collectForkScopeNuids,
  deploySubAgent,
} from '../packages/swarm/dist/index.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

test('Wave D1: recursive ContainerNode, deterministic parentContainerId, cycle guard, and parentContainerId rollups', () => {
  assert.equal(
    resolveDeterministicParentContainerId({ fields: { parent_container_id: 'box:auth' }, parentPlaceNuid: 'P1' }),
    'box:auth',
  );
  assert.equal(
    resolveDeterministicParentContainerId({ parentPlaceNuid: 'ODIN-MOD-1' }),
    'ODIN-MOD-1',
  );
  assert.equal(
    resolveDeterministicParentContainerId({ fields: { service_box: 'billing/payments' } }),
    'box:billing/payments',
  );
  assert.equal(
    resolveDeterministicParentContainerId({ tags: ['box:net'] }),
    'box:net',
  );
  assert.equal(
    resolveDeterministicParentContainerId({ fields: { sub_cartridge_id: 'payments' } }),
    'sub-cartridge:payments',
  );
  assert.equal(
    resolveDeterministicParentContainerId({ fields: { repo_scope: 'core' } }),
    'cartridge:core',
  );
  assert.equal(
    resolveDeterministicParentContainerId({ fields: { shelf_id: 'main' } }),
    'shelf:main',
  );
  assert.equal(
    resolveDeterministicParentContainerId({ fields: { vault_id: 'self' } }),
    'vault:self',
  );

  // Acyclic check & cycle detection
  const goodMap = new Map([
    ['vault:v', { id: 'vault:v', parentContainerId: null }],
    ['shelf:s', { id: 'shelf:s', parentContainerId: 'vault:v' }],
    ['cartridge:c', { id: 'cartridge:c', parentContainerId: 'shelf:s' }],
    ['sub-cartridge:sc', { id: 'sub-cartridge:sc', parentContainerId: 'cartridge:c' }],
    ['box:b', { id: 'box:b', parentContainerId: 'sub-cartridge:sc' }],
    ['card:k', { id: 'card:k', parentContainerId: 'box:b' }],
  ]);
  assert.deepEqual(validateContainerTreeAcyclic(goodMap), { ok: true });
  const badMap = new Map([
    ['a', { id: 'a', parentContainerId: 'b' }],
    ['b', { id: 'b', parentContainerId: 'a' }],
  ]);
  const badRes = validateContainerTreeAcyclic(badMap);
  assert.equal(badRes.ok, false);
  assert.ok(badRes.cyclePath.length >= 2);

  // UCS extraction populates deterministic parentContainerId and round-trips legacy container
  const card = {
    id: 'ODIN-TEC-D1',
    nuid: 'ODIN-TEC-D1',
    title: 'payCharge',
    sig: 'TEC',
    type: 'TEC',
    version: 1,
    content: '',
    tags: ['box:payments'],
    fields: {
      service_box: 'billing/payments',
      summary: 'Executes a payment charge.',
    },
    boundary: {
      state: 'open',
      ...defaultPermsForBoundaryState('open'),
      clearance: 'public',
    },
  };
  const legacyUcs = extractUniversalContainer(card);
  assert.equal(legacyUcs.spatial.parentContainerId, 'box:billing/payments');
  const node = extractCognitiveNode(card);
  assert.equal(node.topology.parentContainerId, 'box:billing/payments');
  assert.equal(node.topology.containerKind, 'card');
  const roundLegacy = toLegacyUniversalContainer(node);
  assert.equal(roundLegacy.spatial.parentContainerId, 'box:billing/payments');
  const roundNode = fromLegacyUniversalContainer(roundLegacy);
  assert.equal(roundNode.topology.parentContainerId, 'box:billing/payments');

  // NodeBoundaryTable rejects cycles and propagateContainerRollups walks parentContainerId recursively
  const symbols = new CognitiveSymbolTable();
  const topo = new FractalTopologyIndex(symbols);
  const bnd = new NodeBoundaryTable();
  const vId = symbols.internEntity('vault:v');
  const sId = symbols.internEntity('shelf:s');
  const cId = symbols.internEntity('cartridge:c');
  const scId = symbols.internEntity('sub-cartridge:sc');
  const bId = symbols.internEntity('box:b');
  const kId = symbols.internEntity('card:k');

  bnd.setBoundary(vId, { state: 'open', ...defaultPermsForBoundaryState('open'), clearance: 'public' });
  bnd.setBoundary(sId, { state: 'open', ...defaultPermsForBoundaryState('open'), clearance: 'public' });
  bnd.setBoundary(cId, { state: 'open', ...defaultPermsForBoundaryState('open'), clearance: 'public' });
  bnd.setBoundary(scId, { state: 'sealed', epistemicPermMilli: 0, causalPermMilli: 500, kineticPermMilli: 0, physicalPermMilli: 0, clearance: 'author-only' });
  bnd.setBoundary(bId, { state: 'open', ...defaultPermsForBoundaryState('open'), clearance: 'public' });
  bnd.setBoundary(kId, { state: 'open', ...defaultPermsForBoundaryState('open'), clearance: 'public' });
  bnd.setSelfMetrics(kId, { tbdSelfCount: 2, riskSelfMilli: 800 });

  assert.equal(bnd.setParentContainer(sId, vId), true);
  assert.equal(bnd.setParentContainer(cId, sId), true);
  assert.equal(bnd.setParentContainer(scId, cId), true);
  assert.equal(bnd.setParentContainer(bId, scId), true);
  assert.equal(bnd.setParentContainer(kId, bId), true);
  // Cycle attempts fail closed
  assert.equal(bnd.setParentContainer(vId, kId), false);
  assert.equal(bnd.setParentContainer(bId, bId), false);

  propagateContainerRollups(topo, bnd);
  const vaultRollup = bnd.getBoundary(vId);
  assert.equal(vaultRollup.tbdRollupCount, 2);
  assert.equal(vaultRollup.secretTbdRollupCount, 2, 'sealed sub-cartridge must shield descendant TBDs');
  assert.equal(vaultRollup.riskRollupMilli, 400, 'causalPermMilli=500 must attenuate 800 -> 400');

  const lca = findLowestCommonAncestor('card:k', 'sub-cartridge:sc', (id) => {
    const num = symbols.getEntityId(id);
    const pid = bnd.getParentContainer(num);
    return pid >= 0 ? symbols.getEntityName(pid) : null;
  });
  assert.equal(lca.lcaId, 'sub-cartridge:sc');
  assert.equal(lca.isSiblingBranch, false);
});

test('Wave D2 & D3: promoted Box nodes (Heimdall zero-leak), recursive sub-cartridges, legacy compat, and cycle rejection', () => {
  const repo = makeTempDir('odin-wd-repo-');
  const out = makeTempDir('odin-wd-out-');
  try {
    writeFile(path.join(repo, 'bill/pay.ts'), 'export function charge(n: number): number { return n; }\n');
    writeFile(path.join(repo, 'bill/secret_keys.ts'), 'export function masterKey(): string { return "k"; }\n');
    writeFile(path.join(repo, 'bill/sub/refund.ts'), 'export function refund(n: number): number { return n; }\n');
    writeFile(path.join(repo, 'bill/sub/deep/audit.ts'), 'export function audit(): boolean { return true; }\n');

    // D2 + D3: Compile parent cartridge with nested Box path and 2-level recursive childSpecs
    const report = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'bill',
      outDir: out,
      includeRoots: ['bill'],
      serviceBox: 'billing/payments',
      sealedPaths: ['bill/secret_keys.ts'],
      childSpecs: [
        {
          subsystemId: 'bill_sub',
          includeRoots: ['bill/sub'],
          serviceBox: 'billing/refunds',
          childSpecs: [
            {
              subsystemId: 'bill_deep',
              includeRoots: ['bill/sub/deep'],
            },
          ],
        },
      ],
    });
    assert.equal(report.ok, true);
    assert.equal(report.containerKind, 'cartridge');
    assert.equal(report.parentContainerId, null);

    // D2: Box container nodes exclude sealed cards
    const boxes = loadCartridgeBoxNodes(report.romDir);
    assert.equal(boxes.length, 2);
    assert.equal(boxes[0].id, 'box:billing');
    assert.equal(boxes[0].parentContainerId, 'cartridge:bill');
    assert.deepEqual(boxes[0].childBoxIds, ['box:billing/payments']);
    assert.equal(boxes[1].id, 'box:billing/payments');
    assert.equal(boxes[1].parentContainerId, 'box:billing');
    assert.ok(boxes[1].childCardNuids.length >= 1);
    assert.equal(
      boxes[1].childCardNuids.some((n) => n.toLowerCase().includes('secret_keys') || n.toLowerCase().includes('masterkey')),
      false,
      'sealed card NUIDs must never appear in boxes.json',
    );

    // D3: loadCartridgeStackTree loads full 3-level hierarchy
    const tree = loadCartridgeStackTree(report.romDir);
    assert.equal(tree.containerId, 'cartridge:bill');
    assert.equal(tree.children.length, 1);
    assert.equal(tree.children[0].containerId, 'sub-cartridge:bill_sub');
    assert.equal(tree.children[0].parentContainerId, 'cartridge:bill');
    assert.equal(tree.children[0].children.length, 1);
    assert.equal(tree.children[0].children[0].containerId, 'sub-cartridge:bill_deep');
    assert.equal(tree.children[0].children[0].parentContainerId, 'sub-cartridge:bill_sub');

    // Legacy compat: cartridge without boxes.json returns [] cleanly
    const legacyReport = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'bill_legacy',
      outDir: out,
      includeRoots: ['bill'],
    });
    assert.equal(fs.existsSync(path.join(legacyReport.romDir, CARTRIDGE_BOXES_FILENAME)), false);
    assert.deepEqual(loadCartridgeBoxNodes(legacyReport.romDir), []);

    // D3 negative: self-referencing childSpec rejected at build time
    assert.throws(
      () =>
        compileSubsystemCartridge({
          repoRoot: repo,
          subsystemId: 'selfcyc',
          outDir: out,
          includeRoots: ['bill'],
          childSpecs: [{ subsystemId: 'selfcyc', includeRoots: ['bill'] }],
        }),
      (err) => err instanceof ShelfL0Error || /CARTRIDGE_CONTAINER_CYCLE/.test(String(err)),
    );

    // D3 negative: tampered self-cycle (relDir: '.')
    const smPath = path.join(report.romDir, CARTRIDGE_STACK_MANIFEST_FILENAME);
    const origSm = fs.readFileSync(smPath, 'utf8');
    const parsedSm = JSON.parse(origSm);
    fs.writeFileSync(
      smPath,
      JSON.stringify({
        ...parsedSm,
        childCartridges: [{ ...parsedSm.childCartridges[0], relDir: '.' }],
      }),
      'utf8',
    );
    assert.throws(
      () => loadCartridgeStackTree(report.romDir),
      (err) => err instanceof ShelfL0Error && err.code === 'CARTRIDGE_CONTAINER_CYCLE',
    );

    // D3 negative: tampered path-escape cycle (relDir: '../..')
    fs.writeFileSync(
      smPath,
      JSON.stringify({
        ...parsedSm,
        childCartridges: [{ ...parsedSm.childCartridges[0], relDir: '../..' }],
      }),
      'utf8',
    );
    assert.throws(
      () => loadCartridgeStackTree(report.romDir),
      (err) => err instanceof ShelfL0Error && err.code === 'CARTRIDGE_CONTAINER_CYCLE',
    );

    // D3 negative: mutual A -> B -> A ancestor ID cycle
    fs.writeFileSync(smPath, origSm, 'utf8');
    const subSmPath = path.join(report.romDir, 'sub', 'bill_sub', CARTRIDGE_STACK_MANIFEST_FILENAME);
    const subSm = JSON.parse(fs.readFileSync(subSmPath, 'utf8'));
    const deepSmPath = path.join(report.romDir, 'sub', 'bill_sub', 'sub', 'bill_deep', CARTRIDGE_STACK_MANIFEST_FILENAME);
    const deepSm = JSON.parse(fs.readFileSync(deepSmPath, 'utf8'));
    fs.writeFileSync(
      deepSmPath,
      JSON.stringify({ ...deepSm, containerKind: 'cartridge', subsystemId: 'bill' }),
      'utf8',
    );
    assert.throws(
      () => loadCartridgeStackTree(report.romDir),
      (err) => err instanceof ShelfL0Error && err.code === 'CARTRIDGE_CONTAINER_CYCLE',
    );
    fs.writeFileSync(subSmPath, JSON.stringify(subSm), 'utf8');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave D4: structural Envelope non-interference, clearance-checked seams, OsmoticBleedSystem, and Valkyrie fork isolation', () => {
  // 1. Sibling Box A vs Box B Envelope blocking & clearance-checked seam
  const symbols = new CognitiveSymbolTable();
  const topo = new FractalTopologyIndex(symbols);
  const bnd = new NodeBoundaryTable();
  const rootId = symbols.internEntity('CARTRIDGE_ROOT');
  const boxAId = symbols.internEntity('BOX_A');
  const boxBId = symbols.internEntity('BOX_B');
  const cardAId = symbols.internEntity('CARD_A');
  const cardBId = symbols.internEntity('CARD_B');
  for (const id of [rootId, boxAId, boxBId, cardAId, cardBId]) {
    bnd.setBoundary(id, { state: 'open', ...defaultPermsForBoundaryState('open'), clearance: 'public' });
  }
  bnd.setParentContainer(boxAId, rootId);
  bnd.setParentContainer(boxBId, rootId);
  bnd.setParentContainer(cardAId, boxAId);
  bnd.setParentContainer(cardBId, boxBId);
  topo.addEdge({ source: 'CARD_A', target: 'CARD_B', relType: 'refs', axis: 'associative', direction: 'forward' });

  const blocked = canCrossContainerEnvelopes(cardAId, cardBId, bnd, { observerClearance: 'author-only' });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'blocked_sibling_envelope');
  assert.equal(blocked.lcaNodeId, rootId);

  const walkBlocked = topo.walkWithEnvelopeIsolation('CARD_A', bnd, { observerClearance: 'public' });
  assert.deepEqual(walkBlocked.reachable, ['CARD_A']);
  assert.equal(walkBlocked.blockedCrossBranchEdges, 1);

  // Register clearance-checked seam requiring 'known-to-related'
  bnd.registerEnvelopeSeam(boxAId, boxBId, rootId, 'known-to-related');
  const stillPublicBlocked = canCrossContainerEnvelopes(cardAId, cardBId, bnd, { observerClearance: 'public' });
  assert.equal(stillPublicBlocked.allowed, false);
  const allowedGuild = canCrossContainerEnvelopes(cardAId, cardBId, bnd, { observerClearance: 'known-to-related' });
  assert.equal(allowedGuild.allowed, true);
  assert.equal(allowedGuild.reason, 'granted_seam');
  const walkAllowed = topo.walkWithEnvelopeIsolation('CARD_A', bnd, { observerClearance: 'known-to-related' });
  assert.deepEqual(walkAllowed.reachable, ['CARD_A', 'CARD_B']);
  assert.equal(walkAllowed.blockedCrossBranchEdges, 0);

  // 2. OsmoticBleedSystem respects sealed/isolated envelopes across parentContainerId
  const registry = new WorldRegistry();
  const bus = new EventBus();
  const makeTrace = (ppm) => [{
    elementId: 'moisture',
    tag: 'Moisture',
    ppm,
    volatility: 0.5,
    binding: 0.2,
    valence: 0,
    polarity: 0,
    activationEnergy: 0,
  }];
  const setEntity = (entityId, { containmentState, ppm, parentContainerId }) => {
    registry.setComponent(entityId, 'envelope', {
      entityId,
      insulationRating: 0,
      permeabilityRating: 1.0,
      thermalConductivity: 1.0,
      radiationShielding: 0,
      corrosionResistance: 0,
      containmentState,
    });
    registry.setComponent(entityId, 'contents', {
      entityId,
      capacityKg: 100,
      maxSlots: 10,
      isLocked: false,
      isSealed: containmentState === 'Sealed' || containmentState === 'Isolated',
      childEntityIds: [],
      ambientTraces: makeTrace(ppm),
    });
    registry.setComponent(entityId, 'spatial', {
      entityId,
      zoneId: 'root',
      localX: 0,
      localY: 0,
      localZ: 0,
      posX: 0,
      posY: 0,
      posZ: 0,
      velocityX: 0,
      velocityY: 0,
      velocityZ: 0,
      adjacentEntityIds: [],
      parentContainerId,
    });
  };
  setEntity('ROOT', { containmentState: 'Open', ppm: 100000, parentContainerId: null });
  setEntity('OPEN_CHILD', { containmentState: 'Open', ppm: 0, parentContainerId: 'ROOT' });
  setEntity('SEALED_CHILD', { containmentState: 'Sealed', ppm: 0, parentContainerId: 'ROOT' });
  setEntity('ISO_PARENT', { containmentState: 'Isolated', ppm: 100000, parentContainerId: 'ROOT' });
  setEntity('CHILD_OF_ISO', { containmentState: 'Open', ppm: 0, parentContainerId: 'ISO_PARENT' });
  const bleedSys = new OsmoticBleedSystem();
  bleedSys.start(registry, bus);
  for (let t = 0; t < 5; t += 1) bleedSys.update(100);
  assert.ok(registry.getComponent('OPEN_CHILD', 'contents').ambientTraces[0].ppm > 0, 'open child should receive bleed');
  assert.equal(registry.getComponent('SEALED_CHILD', 'contents').ambientTraces[0].ppm, 0, 'sealed child must not receive bleed');
  assert.equal(registry.getComponent('CHILD_OF_ISO', 'contents').ambientTraces[0].ppm, 0, 'child of isolated parent must not receive bleed');

  // 3. Valkyrie fork containment: sibling Box B is excluded from Box A scoped fork and canon is untouched
  const engine = createEngine();
  const baseCards = [
    { nuid: 'CART', title: 'Cartridge', sig: 'SYS', fields: {} },
    { nuid: 'BOX_A', title: 'Box A', sig: 'SYS', parentPlaceNuid: 'CART', fields: {} },
    { nuid: 'BOX_B', title: 'Box B', sig: 'SYS', parentPlaceNuid: 'CART', fields: {} },
    { nuid: 'CARD_A', title: 'Card A', sig: 'CPT', parentPlaceNuid: 'BOX_A', fields: { risk_score: 10 } },
    { nuid: 'CARD_B', title: 'Card B', sig: 'CPT', parentPlaceNuid: 'BOX_B', fields: { risk_score: 20 } },
  ];
  for (const c of baseCards) {
    engine.commands.card.create({ actor: 'creator:syd', card: c });
  }
  engine.commands.link.create({
    actor: 'creator:syd',
    link: {
      id: 'lat-a-b',
      sourceNuid: 'CARD_A',
      targetNuid: 'CARD_B',
      relationshipType: 'part_of',
      direction: 'forward',
      axis: 'compositional',
    },
  });
  const world = engine.store.getWorld('default');
  const scopeNuids = collectForkScopeNuids(world.cards, world.links, 'BOX_A');
  assert.equal(scopeNuids.has('BOX_A'), true);
  assert.equal(scopeNuids.has('CARD_A'), true);
  assert.equal(scopeNuids.has('BOX_B'), false, 'sibling Box B must stay outside Box A fork envelope');
  assert.equal(scopeNuids.has('CARD_B'), false, 'sibling Card B must stay outside Box A fork envelope');

  const canonHashBefore = engine.queries.canonicalHash({ worldId: 'default' });
  deploySubAgent(engine, {
    focalNuid: 'CARD_A',
    scopeRootNuid: 'BOX_A',
    observer: 'creator:syd',
    role: 'creator',
    strategy: {
      branchId: 'br-envelope-test',
      name: 'Envelope Isolation Branch',
      actor: 'creator:syd',
      driveWeights: { safety: 900, curiosity: 800 },
      facts: { danger_perceived: true, lead_available: true },
      candidateWrites: [
        { targetNuid: 'CARD_A', fields: { risk_score: 99 } },
        { targetNuid: 'CARD_B', fields: { risk_score: 999 } },
      ],
    },
  });
  const canonHashAfter = engine.queries.canonicalHash({ worldId: 'default' });
  assert.equal(canonHashAfter, canonHashBefore, 'speculative Valkyrie fork must never mutate parent canon');
  assert.equal(world.cards.get('CARD_A').fields.risk_score, 10);
  assert.equal(world.cards.get('CARD_B').fields.risk_score, 20);
});

test('Wave D dual-locale byte parity (LC_ALL=C vs tr_TR.UTF-8) on boxes.json and nested stack-manifest.json', () => {
  const repo = makeTempDir('odin-wd-loc-repo-');
  const outC = makeTempDir('odin-wd-loc-c-');
  const outTr = makeTempDir('odin-wd-loc-tr-');
  try {
    writeFile(path.join(repo, 'pkg/Alpha_Main.ts'), 'export function InitAlpha(): number { return 1; }\n');
    writeFile(path.join(repo, 'pkg/sub/Index_Sub.ts'), 'export function InitSub(): number { return 2; }\n');
    const run = (locale, outDir) => {
      const script = `
        import { compileSubsystemCartridge } from ${JSON.stringify(storePkgUrl)};
        compileSubsystemCartridge({
          repoRoot: ${JSON.stringify(repo)},
          subsystemId: 'pkg',
          outDir: ${JSON.stringify(outDir)},
          includeRoots: ['pkg'],
          serviceBox: 'Domain/Payments',
          childSpecs: [{ subsystemId: 'pkg_sub', includeRoots: ['pkg/sub'], serviceBox: 'Domain/Refunds' }],
        });
      `;
      execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
        { encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
      );
    };
    run('C', outC);
    run('tr_TR.UTF-8', outTr);
    for (const rel of [
      path.join('pkg', CARTRIDGE_BOXES_FILENAME),
      path.join('pkg', CARTRIDGE_STACK_MANIFEST_FILENAME),
      path.join('pkg', 'sub', 'pkg_sub', CARTRIDGE_BOXES_FILENAME),
      path.join('pkg', 'sub', 'pkg_sub', CARTRIDGE_STACK_MANIFEST_FILENAME),
    ]) {
      assert.ok(
        fs.readFileSync(path.join(outC, rel)).equals(fs.readFileSync(path.join(outTr, rel))),
        `expected byte parity for ${rel}`,
      );
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outC, { recursive: true, force: true });
    fs.rmSync(outTr, { recursive: true, force: true });
  }
});
