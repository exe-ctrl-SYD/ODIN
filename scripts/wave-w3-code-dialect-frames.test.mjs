// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/wave-w3-code-dialect-frames.test.mjs | @lang: javascript | @theory: Unified Code-Dialect Frame Projection & Advisory Code-Domain Mismatch Receipts
// @intent: Verify Wave W3 (White-Team Doc 2 Sections 3-4): read-only LexicalOverlayView code-dialect projection with zero base spine mutation, CartridgeBoxContainerNode fail-closed adapter, all 5 typed Code-Domain mismatch classes routed through walkBlameChain in read-only advisory mode, opaque UNLOCALIZED_EXTERNAL_BOUNDARY across sealed seams, dual-locale byte parity, and MCP tools/list ceilings.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const coreUrl = pathToFileURL(path.join(rootDir, 'packages', 'core', 'dist', 'index.js')).href;
const storeUrl = pathToFileURL(path.join(rootDir, 'packages', 'core-store-json', 'dist', 'index.js')).href;
const lingUrl = pathToFileURL(path.join(rootDir, 'packages', 'linguistics', 'dist', 'index.js')).href;
const mcpUrl = pathToFileURL(path.join(rootDir, 'packages', 'mcp', 'dist', 'index.js')).href;

const corePkg = await import(coreUrl);
const storePkg = await import(storeUrl);
const lingPkg = await import(lingUrl);
const mcpPkg = await import(mcpUrl);

const {
  YggdrasilLexicalGraph,
  defaultPermsForBoundaryState,
} = corePkg;

const {
  projectCodeDialectFrameOverlay,
  projectCartridgeBoxCodeDialectOverlay,
} = storePkg;

const {
  runAdvisoryCodeCardContractCheck,
} = lingPkg;

const { createHeadlessOdinSession, createOdinMcpServer } = mcpPkg;

function openBnd(clearance = 'public') {
  return { state: 'open', ...defaultPermsForBoundaryState('open'), clearance };
}

function sealedBnd(clearance = 'author-only') {
  return {
    state: 'sealed',
    epistemicPermMilli: 0,
    causalPermMilli: 0,
    kineticPermMilli: 0,
    physicalPermMilli: 0,
    clearance,
  };
}

function makeCodeCard(overrides = {}) {
  return {
    id: 'TEC-NORM-1',
    nuid: 'TEC-NORM-1',
    version: 1,
    title: 'normalizeServicePath',
    sig: 'TEC',
    type: 'TEC',
    tags: ['code-card'],
    content: '',
    boundary: openBnd('public'),
    fields: {
      symbol_name: 'normalizeServicePath',
      symbol_kind: 'function',
      exported: true,
      signature: 'normalizeServicePath(rawPath, scope)',
      calls_preview: 'trimScope, compareCodeUnit',
      members_preview: 'rawPath, scope',
      preconditions: ['non_empty_path'],
      effects: ['path_normalized'],
      invariants: ['idempotent'],
      wraps: 'trimScope',
      summary: 'Normalizes a service path deterministically.',
    },
    ...overrides,
  };
}

test('Wave W3 (Projection): read-only code-dialect overlay projects frame axes without mutating prose base spine', () => {
  const base = new YggdrasilLexicalGraph();
  const baseSizeBefore = base.size;
  const baseSnapBefore = JSON.stringify(base.exportSnapshot());

  const card = makeCodeCard();
  const res = projectCodeDialectFrameOverlay({
    baseLexicon: base,
    containerId: 'box:router',
    boundary: openBnd('public'),
    observerClearance: 'public',
    cards: [card],
  });

  assert.equal(res.projectedCount, 1);
  assert.equal(res.truncatedByCap, false);
  const frame = res.overlay.getSynset('code:normalizeservicepath.v.01');
  assert.ok(frame);
  assert.equal(frame.pos, 'VERB');
  assert.equal(frame.arity, 2);
  assert.equal(frame.troponymOf, 'code:trimscope.v.01');
  assert.deepEqual(frame.preconditions, ['non_empty_path']);
  assert.deepEqual(frame.effects, ['path_normalized']);
  assert.deepEqual(frame.entails, ['idempotent']);
  assert.deepEqual(frame.causes, ['idempotent']);
  assert.deepEqual(frame.derivesFrom, { baseId: 'code:trimscope.v.01', affixRuleId: 'adapter' });
  assert.deepEqual(frame.registerPolarity, { register: 'formal', intensityMilli: 500 });

  // Prose base spine MUST remain completely untouched
  assert.equal(base.size, baseSizeBefore);
  assert.equal(base.getSynset('code:normalizeservicepath.v.01'), undefined);
  assert.equal(JSON.stringify(base.exportSnapshot()), baseSnapBefore);
});

test('Wave W3 (Cartridge Box): projectCartridgeBoxCodeDialectOverlay fail-closes on sealed author-only boxes', () => {
  const base = new YggdrasilLexicalGraph();
  const secretCard = makeCodeCard({
    id: 'TEC-SECRET-1',
    nuid: 'TEC-SECRET-1',
    title: 'secretVaultGate',
    boundary: sealedBnd('author-only'),
    fields: { symbol_name: 'secretVaultGate', symbol_kind: 'function', exported: false, signature: 'secretVaultGate(token)' },
  });
  const box = {
    id: 'box:sealed-vault',
    containerKind: 'box',
    name: 'sealed-vault',
    parentContainerId: 'cartridge:core',
    childCardNuids: [secretCard.nuid],
    childBoxIds: [],
    boundary: sealedBnd('author-only'),
  };
  const cardsByNuid = new Map([[secretCard.nuid, secretCard]]);

  const pubView = projectCartridgeBoxCodeDialectOverlay({
    box,
    cardsByNuid,
    baseLexicon: base,
    observerClearance: 'public',
  });
  assert.equal(pubView.projectedCount, 0);
  assert.deepEqual(pubView.frameIds, []);
  assert.equal(pubView.overlay.getSynset('code:secretvaultgate.v.01'), undefined);

  const authView = projectCartridgeBoxCodeDialectOverlay({
    box,
    cardsByNuid,
    baseLexicon: base,
    observerClearance: 'author-only',
  });
  assert.equal(authView.projectedCount, 1);
  assert.ok(authView.overlay.getSynset('code:secretvaultgate.v.01'));
});

test('Wave W3 (Advisory): emits all 5 typed Code-Domain mismatch classes & opaque sealed blame in read-only mode', () => {
  const card = makeCodeCard();

  const staleAssertionSrc = ['ass', 'ert.match(fn', 'Card.content, /Cal', 'ls:/)'].join('');
  const check = runAdvisoryCodeCardContractCheck({
    card,
    expectedArity: 3, // skew vs actual 2
    expectedEffects: ['path_normalized', 'audit_emitted'], // audit_emitted orphan
    siblingNormalizations: [
      { branchId: 'serial', normalizedValue: 'svc/alpha', containerId: 'box:serial', boundary: openBnd('public') },
      { branchId: 'worker', normalizedValue: 'SVC/ALPHA', containerId: 'box:worker', boundary: openBnd('public') },
    ],
    consumerFieldAssertions: [
      { assertionSource: staleAssertionSrc, targetField: 'content' },
      { assertionSource: 'complex_rx', regexPattern: '(?=foo)(?:bar|baz)+[0-9]{2,4}' },
    ],
    observerClearance: 'public',
  });

  assert.equal(check.mode, 'read-only-advisory');
  assert.equal(check.ok, false);
  assert.equal(check.scarsApplied, 0);
  assert.equal(check.demotionsApplied, 0);

  const codes = new Set(check.mismatches.map((m) => m.code));
  assert.ok(codes.has('NORMALIZATION_ASYMMETRY'));
  assert.ok(codes.has('STALE_FIELD_ASSERTION'));
  assert.ok(codes.has('CONTRACT_ARITY_SKEW'));
  assert.ok(codes.has('ORPHAN_FRAME_EFFECT'));
  assert.ok(codes.has('UNCHECKED_OPAQUE_ASSERTION'));

  const normMismatch = check.mismatches.find((m) => m.code === 'NORMALIZATION_ASYMMETRY');
  assert.equal(normMismatch?.blame?.outcome, 'LOCALIZED_LEAF_VIOLATION');
  assert.equal(normMismatch?.blame?.blamedNodeId, 'worker');

  // Sealed container seam MUST return opaque UNLOCALIZED_EXTERNAL_BOUNDARY identical across root and sealed parent
  const sealedCheck = runAdvisoryCodeCardContractCheck({
    card,
    siblingNormalizations: [
      { branchId: 'serial', normalizedValue: 'a', containerId: 'box:pub', boundary: openBnd('public') },
      { branchId: 'secret_worker', normalizedValue: 'b', containerId: 'box:sealed', boundary: sealedBnd('author-only') },
    ],
    observerClearance: 'public',
  });
  const rootCheck = runAdvisoryCodeCardContractCheck({
    card,
    siblingNormalizations: [
      { branchId: 'serial', normalizedValue: 'a' },
      { branchId: 'worker', normalizedValue: 'b' },
    ],
    derivationTrace: [
      { stepId: 0, parentStep: null, kind: 'root', nodeId: 'root', containerId: 'root', contractSatisfied: true },
      { stepId: 1, parentStep: 0, kind: 'external', nodeId: 'ext', containerId: 'ext', contractSatisfied: false },
    ],
    observerClearance: 'public',
  });
  const sealedBlame = sealedCheck.mismatches[0]?.blame;
  const rootBlame = rootCheck.mismatches[0]?.blame;
  assert.equal(sealedBlame?.outcome, 'UNLOCALIZED_EXTERNAL_BOUNDARY');
  assert.deepEqual(sealedBlame, rootBlame);
});

test('Wave W3 (Parity & Ceilings): LC_ALL=C === tr_TR.UTF-8 byte parity and MCP tools/list ceilings intact', async () => {
  const parityScript = `
    import { YggdrasilLexicalGraph, defaultPermsForBoundaryState } from ${JSON.stringify(coreUrl)};
    import { projectCodeDialectFrameOverlay } from ${JSON.stringify(storeUrl)};
    import { runAdvisoryCodeCardContractCheck } from ${JSON.stringify(lingUrl)};
    const base = new YggdrasilLexicalGraph();
    const card = {
      id: 'TEC-I', nuid: 'TEC-I', version: 1, title: 'InspectItem', sig: 'TEC', type: 'TEC',
      tags: ['code-card'], content: '', boundary: { state: 'open', ...defaultPermsForBoundaryState('open'), clearance: 'public' },
      fields: { symbol_name: 'InspectItem', symbol_kind: 'function', exported: true, signature: 'InspectItem(id)', calls_preview: 'loadItem', effects: ['loaded'] },
    };
    const proj = projectCodeDialectFrameOverlay({ baseLexicon: base, cards: [card] });
    const staleSrc = ['ass', 'ert.match(fn', 'Card.content, /Cal', 'ls:/)'].join('');
    const chk = runAdvisoryCodeCardContractCheck({
      card, expectedArity: 2, expectedEffects: ['missing_effect'],
      siblingNormalizations: [{ branchId: 'a', normalizedValue: 'I' }, { branchId: 'b', normalizedValue: 'i' }],
      consumerFieldAssertions: [{ assertionSource: staleSrc, targetField: 'content' }, { assertionSource: 'rx', regexPattern: '(?:a|b)+' }],
    });
    process.stdout.write(JSON.stringify({ frameIds: proj.frameIds, mismatches: chk.mismatches }));
  `;
  const runLocale = (loc) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', parityScript], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: loc, LANG: loc },
    });
  assert.equal(runLocale('C'), runLocale('tr_TR.UTF-8'));

  const configs = [
    ['full', { profile: 'full', readOnly: false }, 22500],
    ['lite', { profile: 'lite', readOnly: false }, 10800],
    ['lite --read-only', { profile: 'lite', readOnly: true }, 5800],
  ];
  for (const [label, sec, ceiling] of configs) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-w3-mcp-ceilings-'));
    const session = createHeadlessOdinSession({ dataRootDir: tmpDir, security: sec });
    const mcp = createOdinMcpServer(session);
    try {
      const res = await mcp.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
      const chars = JSON.stringify(res.result.tools).length;
      assert.ok(chars <= ceiling, `${label} tools/list=${chars} exceeded ceiling ${ceiling}`);
    } finally {
      session.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});
