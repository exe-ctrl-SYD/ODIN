// @target: /scripts/wave-f2-tree-and-organ-wiring.test.mjs | @lang: javascript | @theory: Structural Tree Propagation & Organ Envelope Wiring
// @intent: Verify Wave F2: self-vault deterministic parentContainerId + cross-module call-site reference links, default boxes.json emission on cartridge build-all with shelf-root l0-routing.bin, open-card summaryDigest omission in vorIndexer & proofDemo, Rete envelope guard, Sleep readCardContent + parentContainerId tagging, and Kvasir/Gjallarhorn loadCartridgeStackTree + canCrossContainerEnvelopes isolation.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  CognitiveSymbolTable,
  FactArena,
  FactKind,
  LeanReteEngine,
  NodeBoundaryTable,
  createEngine,
  defaultPermsForBoundaryState,
  runCoreSleepCycleStep,
} from '../packages/core/dist/index.js';
import {
  CARTRIDGE_BOXES_FILENAME,
  indexRepositoryWithVor,
  loadCartridgeBoxNodes,
  runSideBySideProofDemo,
} from '../packages/core-store-json/dist/index.js';
import {
  kvasirResolveCardRef,
  soundGjallarhornPlan,
} from '../packages/mcp/dist/index.js';
import { persistVorIndexToVault } from './index-self-vault.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliPath = path.join(rootDir, 'scripts/odin-cli.mjs');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function openBnd(clearance = 'public') {
  return { state: 'open', ...defaultPermsForBoundaryState('open'), clearance };
}

function sealedBnd(clearance = 'author-only') {
  return { state: 'sealed', ...defaultPermsForBoundaryState('sealed'), clearance };
}

test('Wave F2-1: persistVorIndexToVault emits non-null parentContainerId, preserves parentPlaceNuid, and adds cross-module reference links', () => {
  const repo = makeTempDir('odin-wf2-sv-repo-');
  const dataDir = makeTempDir('odin-wf2-sv-data-');
  try {
    writeFile(
      path.join(repo, 'src/provider.ts'),
      'export function computeWidgetTotal(n: number): number { return n * 2; }\n',
    );
    writeFile(
      path.join(repo, 'src/consumer.ts'),
      'export function runWidgetFlow(x: number): number { return computeWidgetTotal(x); }\n',
    );
    const saved = persistVorIndexToVault({
      repoRoot: repo,
      dataDir,
      workspaceId: 'wf2-sv',
      includeRoots: ['src'],
      serviceBox: 'billing/widgets',
      fresh: true,
    });
    assert.equal(saved.ok, true);
    const vaultRaw = JSON.parse(fs.readFileSync(saved.vaultPath, 'utf8'));
    assert.ok(vaultRaw.cards.length >= 4);
    for (const card of vaultRaw.cards) {
      assert.equal(
        typeof card.parentContainerId,
        'string',
        `card ${card.nuid} missing non-null parentContainerId`,
      );
      assert.ok(card.parentContainerId.length > 0);
      assert.equal(card.fields.parent_container_id, card.parentContainerId);
      if (card.sig === 'TEC') {
        assert.equal(typeof card.parentPlaceNuid, 'string', 'parentPlaceNuid must remain intact');
      }
    }
    const refLinks = vaultRaw.links.filter(
      (l) => l.relationshipType === 'references' && l.axis === 'causal',
    );
    assert.ok(refLinks.length >= 1, 'expected at least one cross-module references call-site link');
    for (const l of refLinks) {
      assert.equal(typeof l.sourceNuid, 'string');
      assert.equal(typeof l.targetNuid, 'string');
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('Wave F2-2: odin-cli cartridge build-all emits boxes.json by default and writes shelf-root l0-routing.bin', () => {
  const repo = makeTempDir('odin-wf2-ba-repo-');
  const out = makeTempDir('odin-wf2-ba-out-');
  try {
    writeFile(path.join(repo, 'alpha/mod.ts'), 'export function alphaFn(): number { return 1; }\n');
    const res = spawnSync(
      process.execPath,
      [
        '--max-old-space-size=96',
        '--max-semi-space-size=2',
        cliPath,
        'cartridge',
        'build-all',
        '--repo',
        repo,
        '--out-dir',
        out,
        '--subsystems',
        'alpha',
      ],
      { cwd: rootDir, encoding: 'utf8' },
    );
    assert.equal(res.status, 0, `${res.stdout}\n${res.stderr}`);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.l0IndexPath, path.join(out, 'l0-routing.bin'));
    assert.equal(fs.existsSync(parsed.l0IndexPath), true);
    const boxesPath = path.join(out, 'alpha', CARTRIDGE_BOXES_FILENAME);
    assert.equal(fs.existsSync(boxesPath), true, 'build-all must emit boxes.json by default');
    const boxes = loadCartridgeBoxNodes(path.join(out, 'alpha'));
    assert.ok(boxes.length >= 1);
    assert.equal(boxes[0].id, 'box:alpha');
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('Wave F2-3: vorIndexer and proofDemo omit redundant summaryDigest on open/public cards while keeping it on sealed cards', () => {
  const repo = makeTempDir('odin-wf2-sd-repo-');
  try {
    writeFile(path.join(repo, 'src/a.ts'), 'import { dep } from "some-dep";\nexport class Sub extends BaseClass { go() { return dep; } }\n');
    writeFile(path.join(repo, 'src/secret.ts'), 'export function secretFn(): string { return "s"; }\n');
    const vorRes = indexRepositoryWithVor({
      repoRoot: repo,
      includeRoots: ['src'],
      sealedPaths: ['src/secret.ts'],
    });
    const openCards = vorRes.cards.filter((c) => c.boundary?.state === 'open');
    const sealedCards = vorRes.cards.filter((c) => c.boundary?.state === 'sealed');
    assert.ok(openCards.length > 0);
    assert.ok(sealedCards.length > 0);
    for (const c of openCards) {
      assert.equal(
        c.boundary.summaryDigest,
        undefined,
        `open card ${c.nuid} should not carry redundant boundary.summaryDigest`,
      );
    }
    for (const c of sealedCards) {
      assert.equal(typeof c.boundary.summaryDigest, 'string');
      assert.ok(c.boundary.summaryDigest.length > 0);
    }
    const demo = runSideBySideProofDemo({ dryRun: true });
    assert.equal(demo.odinPassed, demo.totalCapabilities);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('Wave F2-4: LeanReteEngine enforces Envelope non-interference and stays default-open without boundaries', () => {
  const arena = new FactArena();
  const symbols = arena.symbols;
  const bnd = new NodeBoundaryTable();
  const rete = new LeanReteEngine(symbols);

  const rootId = symbols.internEntity('cartridge:root');
  const boxAId = symbols.internEntity('box:a');
  const boxBId = symbols.internEntity('box:b');
  const cardAId = symbols.internEntity('CARD_A');
  const cardBId = symbols.internEntity('CARD_B');
  const sealedCardId = symbols.internEntity('CARD_SEALED');
  const kHot = symbols.internKey('hot');

  bnd.setBoundary(rootId, openBnd());
  bnd.setBoundary(boxAId, openBnd());
  bnd.setBoundary(boxBId, openBnd());
  bnd.setBoundary(cardAId, openBnd());
  bnd.setBoundary(cardBId, openBnd());
  bnd.setBoundary(sealedCardId, sealedBnd('author-only'));

  bnd.setParentContainer(boxAId, rootId);
  bnd.setParentContainer(boxBId, rootId);
  bnd.setParentContainer(cardAId, boxAId);
  bnd.setParentContainer(cardBId, boxBId);
  bnd.setParentContainer(sealedCardId, boxAId);

  arena.setFact(cardAId, kHot, FactKind.BOOL, 1);
  arena.setFact(cardBId, kHot, FactKind.BOOL, 1);
  arena.setFact(sealedCardId, kHot, FactKind.BOOL, 1);

  rete.addRule({
    id: 'r-hot',
    salience: 10,
    conditions: [{ key: 'hot', op: 'truthy' }],
    target: 'rule',
    payloadId: 'p-hot',
  });
  rete.fullSyncFromArena(arena);

  // Default-open without boundaries
  const openAgenda = rete.evaluateAgenda(arena);
  assert.equal(openAgenda.length, 3);

  // From Box A without seam: sees only CARD_A (CARD_B blocked as sibling, CARD_SEALED blocked as sealed)
  const scopedPublic = rete.evaluateAgenda(arena, {
    boundaries: bnd,
    observerClearance: 'public',
    sourceContainerId: boxAId,
  });
  assert.deepEqual(scopedPublic.map((i) => i.entityNuids[0]), ['CARD_A']);

  // Grant seam box:a -> box:b requiring known-to-related
  bnd.registerEnvelopeSeam(boxAId, boxBId, rootId, 'known-to-related');
  const scopedRelated = rete.evaluateAgenda(arena, {
    boundaries: bnd,
    observerClearance: 'known-to-related',
    sourceContainerId: boxAId,
  });
  assert.deepEqual(scopedRelated.map((i) => i.entityNuids[0]).sort(), ['CARD_A', 'CARD_B']);

  // Author-only sees all 3 inside/across seam
  const scopedAuthor = rete.evaluateAgenda(arena, {
    boundaries: bnd,
    observerClearance: 'author-only',
    sourceContainerId: boxAId,
  });
  assert.equal(scopedAuthor.length, 3);
});

test('Wave F2-5: runCoreSleepCycleStep honors readCardContent callback, tags parentContainerId, and isolates sealed cards', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'CARD_SPILLED_SLEEP',
      title: 'Settled Spilled Card',
      type: 'CPT',
      sig: 'CPT',
      tags: ['alpha'],
      content: '',
      fields: {
        status: 'asserted',
        confidence: '900',
        independent_sources: 'src-a|src-b',
        service_box: 'ops/sleep',
        contentRef: 'odrerir:CARD_SPILLED_SLEEP:100:0',
      },
    },
  });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'CARD_SEALED_SLEEP',
      title: 'Sealed Sleep Target',
      type: 'CPT',
      sig: 'CPT',
      tags: [],
      content: 'SECRET_SLEEP_PAYLOAD',
      fields: { status: 'asserted', confidence: '950', independent_sources: 'src-a|src-b' },
      boundary: sealedBnd('author-only'),
    },
  });

  const readNuids = [];
  const res = runCoreSleepCycleStep({
    engine,
    worldId: 'default',
    commitPolicy: 'stage-review',
    role: 'external',
    observer: 'external:sleep',
    readCardContent: (card) => {
      readNuids.push(card.nuid);
      return card.nuid === 'CARD_SPILLED_SLEEP' ? 'Full spilled body with [TBD:gap]' : '';
    },
  });
  assert.equal(res.ok, true);
  assert.equal(readNuids.includes('CARD_SPILLED_SLEEP'), true);
  assert.equal(readNuids.includes('CARD_SEALED_SLEEP'), false, 'non-creator sleep must never inspect sealed cards');
  const prop = res.proposals.find(
    (p) => p.targetNuid === 'CARD_SPILLED_SLEEP' && p.job === 'compact_and_seal',
  );
  assert.ok(prop, 'expected compact_and_seal proposal for CARD_SPILLED_SLEEP');
  assert.equal(prop.parentContainerId, 'box:ops/sleep');
  assert.equal(prop.safeToAutoApply, false, '[TBD:gap] from readCardContent must prevent auto-apply');
});

test('Wave F2-6: Kvasir and Gjallarhorn enforce ContainerNode Envelope isolation and clearance-checked seams', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'MOD_A',
      title: 'src/box_a/a.ts',
      type: 'MOD',
      sig: 'MOD',
      tags: ['ast-ear'],
      content: '',
      fields: { file_path: 'src/box_a/a.ts', service_box: 'box_a' },
      parentContainerId: 'box:box_a',
    },
  });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'MOD_B',
      title: 'src/box_b/b.ts',
      type: 'MOD',
      sig: 'MOD',
      tags: ['ast-ear'],
      content: '',
      fields: { file_path: 'src/box_b/b.ts', service_box: 'box_b' },
      parentContainerId: 'box:box_b',
    },
  });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'BOX_A',
      title: 'Box A',
      type: 'SYS',
      sig: 'SYS',
      tags: [],
      content: '',
      fields: {},
      parentContainerId: 'cartridge:root',
    },
  });
  engine.commands.card.create({
    actor: 'creator:syd',
    card: {
      nuid: 'BOX_B',
      title: 'Box B',
      type: 'SYS',
      sig: 'SYS',
      tags: [],
      content: '',
      fields: {},
      parentContainerId: 'cartridge:root',
    },
  });
  engine.store.getWorld('default').cards.get('MOD_A').parentContainerId = 'BOX_A';
  engine.store.getWorld('default').cards.get('MOD_B').parentContainerId = 'BOX_B';
  engine.commands.link.create({
    actor: 'creator:syd',
    link: {
      id: 'l-b-imports-a',
      sourceNuid: 'MOD_B',
      targetNuid: 'MOD_A',
      relationshipType: 'imports',
      direction: 'forward',
      axis: 'causal',
    },
  });

  const world = engine.store.getWorld('default');
  const obs = { observer: 'ext:agent', role: 'external', actingForCreator: false };

  // Kvasir blocks sibling MOD_B from sourceContainerId=BOX_A without seam
  const blocked = kvasirResolveCardRef(world, 'src/box_b/b.ts', obs, {
    sourceContainerId: 'BOX_A',
    observerClearance: 'public',
  });
  assert.equal(blocked.ok, false);

  // Kvasir allows sibling MOD_B with authorized clearance seam
  const seam = {
    fromContainerId: 'BOX_A',
    toContainerId: 'BOX_B',
    lcaContainerId: 'cartridge:root',
    clearance: 'known-to-related',
  };
  const allowed = kvasirResolveCardRef(world, 'src/box_b/b.ts', obs, {
    sourceContainerId: 'BOX_A',
    observerClearance: 'known-to-related',
    seams: [seam],
  });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.card.nuid, 'MOD_B');

  // Gjallarhorn blocks cross-sibling blast-radius leak from BOX_A without seam
  const planBlocked = soundGjallarhornPlan(world, obs, {
    changedPaths: ['src/box_a/a.ts'],
    sourceContainerId: 'BOX_A',
    observerClearance: 'public',
  });
  assert.equal(planBlocked.ok, true);
  assert.equal(planBlocked.impactedFiles.includes('src/box_b/b.ts'), false);

  // Gjallarhorn includes MOD_B when authorized seam is granted
  const planAllowed = soundGjallarhornPlan(world, obs, {
    changedPaths: ['src/box_a/a.ts'],
    sourceContainerId: 'BOX_A',
    observerClearance: 'known-to-related',
    seams: [seam],
  });
  assert.equal(planAllowed.ok, true);
  assert.equal(planAllowed.impactedFiles.includes('src/box_b/b.ts'), true);
});
