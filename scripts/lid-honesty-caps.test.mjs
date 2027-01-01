// @target: /scripts/lid-honesty-caps.test.mjs | @lang: javascript | @theory: Honest Box & Lid Caps and UCS Lid Honesty Labels
// @intent: Verify Phase (a) (Section 3): uncapped O(N) propagateContainerRollups past 512 descendants, uncapped O(V+E) swarm parent Lid re-roll past 512 nodes, C extractor 128/512 symbol truncation metadata, cartridge consumedKsyms 256 truncation metadata, calls_preview 6-callee truncation metadata, per-file seam cap honesty with EXPORT_SYMBOL exemption, UCS Lid honesty labels/helpers, Heimdall seal masking, and dual-locale parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import {
  CognitiveNodeViewSchema,
  CognitiveSymbolTable,
  FractalTopologyIndex,
  NodeBoundaryTable,
  createEngine,
  extractCognitiveNode,
  projectCognitiveNodeForObserver,
  propagateContainerRollups,
  canAssertAbsentFromLidField,
  canRouteFromLidField,
  isLidEmptyAllowed,
  resolveLidAnswerLabel,
} from '../packages/core/dist/index.js';
import {
  compileSubsystemCartridge,
  extractCFileAst,
  extractSeamsFromSource,
  extractSingleFileWithVor,
  indexRepositoryWithVor,
  loadSubsystemCartridgeCatalog,
} from '../packages/core-store-json/dist/index.js';
import {
  cherryPickBranchToCanon,
  deploySubAgent,
} from '../packages/swarm/dist/index.js';

const rootDir = path.resolve(import.meta.dirname, '..');
const corePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core/dist/index.js')).href;
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

test('LidHonesty #1: propagateContainerRollups rolls up >512 descendants accurately with seal and permeability rules', () => {
  const symbols = new CognitiveSymbolTable();
  const topology = new FractalTopologyIndex(symbols);
  const boundaries = new NodeBoundaryTable();

  const rootId = symbols.internEntity('ROOT');
  boundaries.setBoundary(rootId, { state: 'open', epistemicPermMilli: 1000, causalPermMilli: 1000 });
  boundaries.setSelfMetrics(rootId, { tbdSelfCount: 0, riskSelfMilli: 0 });

  for (let i = 0; i < 600; i += 1) {
    const childName = `CHILD-${i}`;
    const cid = symbols.internEntity(childName);
    boundaries.setBoundary(cid, { state: 'open', epistemicPermMilli: 1000, causalPermMilli: 1000 });
    boundaries.setSelfMetrics(cid, { tbdSelfCount: 1, riskSelfMilli: 0 });
    topology.addEdge({ source: 'ROOT', target: childName, relType: 'contains', direction: 'forward' });
  }

  const sealedBoxId = symbols.internEntity('SEALED-BOX');
  boundaries.setBoundary(sealedBoxId, { state: 'sealed', epistemicPermMilli: 0, causalPermMilli: 250 });
  boundaries.setSelfMetrics(sealedBoxId, { tbdSelfCount: 0, riskSelfMilli: 0 });
  topology.addEdge({ source: 'ROOT', target: 'SEALED-BOX', relType: 'contains', direction: 'forward' });

  for (let i = 0; i < 50; i += 1) {
    const name = `SECRET-DESC-${i}`;
    const id = symbols.internEntity(name);
    boundaries.setBoundary(id, { state: 'open', epistemicPermMilli: 1000, causalPermMilli: 1000 });
    boundaries.setSelfMetrics(id, { tbdSelfCount: 1, riskSelfMilli: i === 0 ? 800 : 0 });
    topology.addEdge({ source: 'SEALED-BOX', target: name, relType: 'contains', direction: 'forward' });
  }

  // Intermediate isolated container must still block descendant causal risk
  const isoId = symbols.internEntity('ISO-BOX');
  boundaries.setBoundary(isoId, { state: 'isolated', epistemicPermMilli: 0, causalPermMilli: 0 });
  boundaries.setSelfMetrics(isoId, { tbdSelfCount: 0, riskSelfMilli: 0 });
  topology.addEdge({ source: 'ROOT', target: 'ISO-BOX', relType: 'contains', direction: 'forward' });

  const isoChildId = symbols.internEntity('ISO-CHILD');
  boundaries.setBoundary(isoChildId, { state: 'open', epistemicPermMilli: 1000, causalPermMilli: 1000 });
  boundaries.setSelfMetrics(isoChildId, { tbdSelfCount: 0, riskSelfMilli: 900 });
  topology.addEdge({ source: 'ISO-BOX', target: 'ISO-CHILD', relType: 'contains', direction: 'forward' });

  propagateContainerRollups(topology, boundaries);
  const rootBnd = boundaries.getBoundary(rootId);
  assert.equal(rootBnd.tbdRollupCount, 650, 'ROOT must include all 600 open + 50 sealed descendant TBDs');
  assert.equal(rootBnd.secretTbdRollupCount, 50, 'ROOT must track exactly 50 sealed descendant TBDs');
  assert.equal(rootBnd.riskRollupMilli, 200, 'sealed causalPermMilli=250 must attenuate 800 risk to 200, isolated 900 -> 0');

  // Linear scaling sanity check at 1,200 children under 96 MB heap
  const sym2 = new CognitiveSymbolTable();
  const top2 = new FractalTopologyIndex(sym2);
  const bnd2 = new NodeBoundaryTable();
  const r2 = sym2.internEntity('ROOT2');
  bnd2.setBoundary(r2, { state: 'open', epistemicPermMilli: 1000, causalPermMilli: 1000 });
  for (let i = 0; i < 1200; i += 1) {
    const name = `N-${i}`;
    const id = sym2.internEntity(name);
    bnd2.setBoundary(id, { state: 'open', epistemicPermMilli: 1000, causalPermMilli: 1000 });
    bnd2.setSelfMetrics(id, { tbdSelfCount: 1, riskSelfMilli: 0 });
    top2.addEdge({ source: 'ROOT2', target: name, relType: 'contains', direction: 'forward' });
  }
  propagateContainerRollups(top2, bnd2);
  assert.equal(bnd2.getBoundary(r2).tbdRollupCount, 1200);
});

test('LidHonesty #2: swarm cherryPickBranchToCanon re-rolls >512 ancestors and >512 descendants without cap', () => {
  // Case A: 600-node ancestor chain
  {
    const engine = createEngine();
    for (let i = 0; i < 600; i += 1) {
      const nuid = `ANC-${i}`;
      engine.commands.card.create({
        actor: 'creator:syd',
        card: {
          nuid,
          title: nuid,
          sig: 'SYS',
          ...(i > 0 ? { parentPlaceNuid: `ANC-${i - 1}` } : {}),
          fields: {},
        },
      });
    }
    const topology = new FractalTopologyIndex(new CognitiveSymbolTable());
    const boundaries = new NodeBoundaryTable();
    const branchRes = deploySubAgent(engine, {
      focalNuid: 'ANC-599',
      scopeRootNuid: 'ANC-599',
      observer: 'creator:syd',
      role: 'creator',
      strategy: {
        branchId: 'br-anc-600',
        name: 'Deep Ancestor TBD',
        actor: 'creator:syd',
        driveWeights: { safety: 900, curiosity: 800 },
        facts: { danger_perceived: true, lead_available: true },
        candidateWrites: [{ targetNuid: 'ANC-599', fields: { open_question: '[TBD]' } }],
      },
    });
    const pick = cherryPickBranchToCanon(engine, branchRes, {
      actor: 'creator:syd',
      topology,
      boundaries,
    });
    assert.equal(pick.ok, true);
    assert.ok(pick.rollups.updatedNuids.length >= 600, `expected >= 600 updated nuids, got ${pick.rollups.updatedNuids.length}`);
    assert.ok(pick.rollups.updatedNuids.includes('ANC-0'), 'root ANC-0 must be included in rollup');
    const rootId = topology.symbols.getEntityId('ANC-0');
    assert.ok(boundaries.getBoundary(rootId).tbdRollupCount >= 1, 'root ANC-0 must see leaf TBD');
  }

  // Case B: HUB with 600 children
  {
    const engine = createEngine();
    engine.commands.card.create({
      actor: 'creator:syd',
      card: { nuid: 'HUB', title: 'Hub', sig: 'SYS', fields: {} },
    });
    for (let i = 0; i < 600; i += 1) {
      const nuid = `DESC-${i}`;
      engine.commands.card.create({
        actor: 'creator:syd',
        card: {
          nuid,
          title: nuid,
          sig: 'SYS',
          parentPlaceNuid: 'HUB',
          fields: { open_question: '[TBD]' },
        },
      });
    }
    const topology = new FractalTopologyIndex(new CognitiveSymbolTable());
    const boundaries = new NodeBoundaryTable();
    const branchRes = deploySubAgent(engine, {
      focalNuid: 'DESC-0',
      scopeRootNuid: 'DESC-0',
      observer: 'creator:syd',
      role: 'creator',
      strategy: {
        branchId: 'br-desc-600',
        name: 'Wide Descendant Update',
        actor: 'creator:syd',
        driveWeights: { safety: 900, curiosity: 800 },
        facts: { danger_perceived: true, lead_available: true },
        candidateWrites: [{ targetNuid: 'DESC-0', fields: { risk_score: 40 } }],
      },
    });
    const pick = cherryPickBranchToCanon(engine, branchRes, {
      actor: 'creator:syd',
      topology,
      boundaries,
    });
    assert.equal(pick.ok, true);
    assert.ok(pick.rollups.updatedNuids.length >= 601, `expected >= 601 updated nuids, got ${pick.rollups.updatedNuids.length}`);
    const hubId = topology.symbols.getEntityId('HUB');
    assert.equal(boundaries.getBoundary(hubId).tbdRollupCount, 600, 'HUB must roll up all 600 child TBDs');
  }
});

test('LidHonesty #3: C extractor 128/512 caps and cartridge consumedKsyms 256 cap record truncation honestly', () => {
  const repo = makeTempDir('odin-lid-honesty-c-');
  const outDir = makeTempDir('odin-lid-honesty-cart-');
  try {
    const bigCLines = [];
    for (let i = 0; i < 600; i += 1) {
      const extCall = `ext_sym_${i % 300}()`;
      bigCLines.push(`int fn_${i}(void) { return ${extCall}; }`);
    }
    const bigCSource = `${bigCLines.join('\n')}\n`;

    const bigHLines = ['#ifndef _BIG_TEST_H', '#define _BIG_TEST_H'];
    for (let i = 0; i < 150; i += 1) {
      bigHLines.push(`#define MACRO_FN_${i}(x) ((x) + ${i})`);
    }
    bigHLines.push('#endif');
    const bigHSource = `${bigHLines.join('\n')}\n`;

    const secretLines = [];
    for (let i = 0; i < 600; i += 1) {
      secretLines.push(`int secret_fn_${i}(void) { return ${i}; }`);
    }
    const secretSource = `${secretLines.join('\n')}\n`;

    writeFile(path.join(repo, 'subsys/big.c'), bigCSource);
    writeFile(path.join(repo, 'subsys/big.h'), bigHSource);
    writeFile(path.join(repo, 'subsys/secret_big.c'), secretSource);

    const bigCAst = extractCFileAst('subsys/big.c', bigCSource);
    assert.equal(bigCAst.symbols.length, 512);
    assert.equal(bigCAst.symbolsTruncated, true);
    assert.equal(bigCAst.symbolsKept, 512);
    assert.equal(bigCAst.symbolsSeen, 600);

    const bigHAst = extractCFileAst('subsys/big.h', bigHSource);
    assert.equal(bigHAst.symbols.length, 128);
    assert.equal(bigHAst.symbolsTruncated, true);
    assert.equal(bigHAst.symbolsKept, 128);
    assert.equal(bigHAst.symbolsSeen, 150);

    const vorRes = indexRepositoryWithVor({
      repoRoot: repo,
      includeRoots: ['subsys'],
      sealedPaths: ['subsys/secret_big.c'],
    });
    assert.equal(vorRes.truncatedSymbolFilesCount, 2, 'only non-sealed truncated files must be counted');

    const bigCMod = vorRes.cards.find((c) => c.sig === 'MOD' && c.fields?.file_path === 'subsys/big.c');
    assert.ok(bigCMod);
    assert.equal(bigCMod.fields.symbolsTruncated, true);
    assert.equal(bigCMod.fields.symbolsKept, 512);
    assert.equal(bigCMod.fields.symbolsSeen, 600);

    const secretMod = vorRes.cards.find((c) => c.sig === 'MOD' && c.fields?.file_path === 'subsys/secret_big.c');
    assert.ok(secretMod);
    assert.equal(secretMod.fields.symbolsTruncated, undefined);
    assert.equal(secretMod.fields.symbolsKept, undefined);
    assert.equal(secretMod.fields.symbolsSeen, undefined);

    const reportDefault = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'subsys_full',
      outDir,
      includeRoots: ['subsys'],
      sealedPaths: ['subsys/secret_big.c'],
    });
    assert.equal(reportDefault.consumedKsymsTruncated, false);
    assert.equal(reportDefault.consumedKsymsKept, 300);
    assert.equal(reportDefault.consumedKsymsSeen, 300);
    assert.equal(reportDefault.unresolvedDroppedCount, 0);

    const report = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'subsys',
      outDir,
      includeRoots: ['subsys'],
      sealedPaths: ['subsys/secret_big.c'],
      maxUnresolvedCalls: 256,
      disableContinuationSpill: true,
    });
    assert.equal(report.indexStatus, 'TRUNCATED');
    assert.equal(report.symbolsTruncated, true);
    assert.equal(report.truncatedSymbolFilesCount, 2);
    assert.ok(report.symbolsKept < report.symbolsSeen, `expected symbolsKept (${report.symbolsKept}) < symbolsSeen (${report.symbolsSeen})`);
    assert.equal(report.consumedKsymsTruncated, true);
    assert.equal(report.consumedKsymsKept, 256);
    assert.equal(report.consumedKsymsSeen, 300);
    assert.equal(report.unresolvedDroppedCount, 44);

    const catalog = loadSubsystemCartridgeCatalog(report.romDir);
    assert.ok(catalog);
    assert.equal(catalog.indexStatus, 'TRUNCATED');
    assert.equal(catalog.symbolsTruncated, true);
    assert.equal(catalog.truncatedSymbolFilesCount, 2);
    assert.ok(catalog.symbolsKept < catalog.symbolsSeen);
    assert.equal(catalog.consumedKsyms.length, 256);
    assert.equal(catalog.consumedKsymsTruncated, true);
    assert.equal(catalog.consumedKsymsKept, 256);
    assert.equal(catalog.consumedKsymsSeen, 300);
    assert.equal(catalog.unresolvedDroppedCount, 44);

    const bigCEntry = catalog.files.find((f) => f.filePath === 'subsys/big.c');
    assert.ok(bigCEntry);
    assert.equal(bigCEntry.symbolsTruncated, true);
    assert.equal(bigCEntry.symbolsKept, 512);
    assert.equal(bigCEntry.symbolsSeen, 600);

    const secretEntry = catalog.files.find((f) => f.filePath === 'subsys/secret_big.c');
    assert.ok(secretEntry);
    assert.equal(secretEntry.symbolsTruncated, undefined);
    assert.equal(secretEntry.symbolsKept, undefined);
    assert.equal(secretEntry.symbolsSeen, undefined);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('LidHonesty #4: calls_preview records callsPreviewTruncated and callsTotalCount at both vorIndexer sites', () => {
  const repo = makeTempDir('odin-lid-honesty-calls-');
  try {
    const nineCalleesTs = [
      'export function fanOutNine() {',
      '  alphaCall();',
      '  bravoCall();',
      '  charlieCall();',
      '  deltaCall();',
      '  echoCall();',
      '  foxtrotCall();',
      '  golfCall();',
      '  hotelCall();',
      '  indiaCall();',
      '}',
      'export function fanOutThree() {',
      '  alphaCall();',
      '  bravoCall();',
      '  charlieCall();',
      '}',
    ].join('\n');

    const single = extractSingleFileWithVor({ relPath: 'src/fan.ts', sourceText: nineCalleesTs });
    const singleNine = single.cards.find((c) => c.sig === 'TEC' && c.fields?.symbol_name === 'fanOutNine');
    assert.ok(singleNine);
    assert.equal(singleNine.fields.calls_preview.split(', ').length, 6);
    assert.equal(singleNine.fields.callsPreviewTruncated, true);
    assert.equal(singleNine.fields.callsTotalCount, 9);

    const singleThree = single.cards.find((c) => c.sig === 'TEC' && c.fields?.symbol_name === 'fanOutThree');
    assert.ok(singleThree);
    assert.equal(singleThree.fields.callsPreviewTruncated, undefined);
    assert.equal(singleThree.fields.callsTotalCount, 3);

    writeFile(path.join(repo, 'src/fan.ts'), nineCalleesTs);
    writeFile(path.join(repo, 'src/secret_fan.ts'), nineCalleesTs);
    const repoRes = indexRepositoryWithVor({
      repoRoot: repo,
      includeRoots: ['src'],
      sealedPaths: ['src/secret_fan.ts'],
    });
    const repoNine = repoRes.cards.find(
      (c) => c.sig === 'TEC' && c.fields?.file_path === 'src/fan.ts' && c.fields?.symbol_name === 'fanOutNine',
    );
    assert.ok(repoNine);
    assert.equal(repoNine.fields.calls_preview.split(', ').length, 6);
    assert.equal(repoNine.fields.callsPreviewTruncated, true);
    assert.equal(repoNine.fields.callsTotalCount, 9);

    const repoThree = repoRes.cards.find(
      (c) => c.sig === 'TEC' && c.fields?.file_path === 'src/fan.ts' && c.fields?.symbol_name === 'fanOutThree',
    );
    assert.ok(repoThree);
    assert.equal(repoThree.fields.callsPreviewTruncated, undefined);
    assert.equal(repoThree.fields.callsTotalCount, 3);

    const secretNine = repoRes.cards.find(
      (c) => c.sig === 'TEC' && c.fields?.file_path === 'src/secret_fan.ts' && c.fields?.symbol_name === 'fanOutNine',
    );
    assert.ok(secretNine);
    assert.equal(secretNine.fields.calls_preview, undefined);
    assert.equal(secretNine.fields.callsPreviewTruncated, undefined);
    assert.equal(secretNine.fields.callsTotalCount, undefined);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test('LidHonesty #6: per-file seam cap keeps EXPORT_SYMBOL after the 40th seam and flags remaining truncation', () => {
  const lateExportLines = [];
  for (let i = 0; i < 45; i += 1) {
    lateExportLines.push(`int seam_helper_${i}(void) { return IS_ENABLED(CONFIG_SEAM_${i}); }`);
  }
  lateExportLines.push('EXPORT_SYMBOL(late_after_cap);');
  const lateExportSource = `${lateExportLines.join('\n')}\n`;

  const exportOnlyLines = [];
  for (let i = 0; i < 45; i += 1) {
    exportOnlyLines.push(`EXPORT_SYMBOL(kept_export_${i});`);
  }
  const exportOnlySource = `${exportOnlyLines.join('\n')}\n`;

  const lateSeams = extractSeamsFromSource('kernel/sched/core.c', lateExportSource, 'kern');
  assert.ok(
    lateSeams.some((s) => s.kind === 'exports_symbol' && s.key === 'ksym:late_after_cap'),
    'EXPORT_SYMBOL after the 40th seam must still be captured',
  );
  assert.equal(lateSeams.seamsTruncated, true);
  assert.equal(lateSeams.seamsKept, lateSeams.length);
  assert.ok(lateSeams.seamsSeen > lateSeams.seamsKept, `expected seamsSeen (${lateSeams.seamsSeen}) > seamsKept (${lateSeams.seamsKept})`);
  assert.equal(lateSeams.filter((s) => s.kind === 'references_kconfig').length, 40);

  const exportOnlySeams = extractSeamsFromSource('kernel/sched/exports.c', exportOnlySource, 'kern');
  assert.equal(exportOnlySeams.filter((s) => s.kind === 'exports_symbol').length, 45);
  assert.equal(exportOnlySeams.seamsTruncated, false);
  assert.equal(exportOnlySeams.seamsKept, 45);
  assert.equal(exportOnlySeams.seamsSeen, 45);

  const single = extractSingleFileWithVor({ relPath: 'kernel/sched/core.c', sourceText: lateExportSource, scope: 'kern' });
  const singleMod = single.cards.find((c) => c.sig === 'MOD' && c.fields?.file_path === 'kernel/sched/core.c');
  assert.ok(singleMod);
  assert.ok(Array.isArray(singleMod.fields.seams));
  assert.ok(singleMod.fields.seams.some((s) => s.key === 'ksym:late_after_cap'));
  assert.equal(singleMod.fields.seamsTruncated, true);
  assert.equal(singleMod.fields.seamsKept, singleMod.fields.seams.length);
  assert.ok(singleMod.fields.seamsSeen > singleMod.fields.seamsKept);

  const lid = extractCognitiveNode(singleMod);
  CognitiveNodeViewSchema.parse(lid);
  assert.equal(lid.boundary.indexStatus, 'TRUNCATED');
  assert.equal(lid.boundary.fieldFidelity?.seams, 'LOSSY');
  assert.deepEqual(lid.boundary.coverage, {
    checked: singleMod.fields.seamsKept,
    total: singleMod.fields.seamsSeen,
  });
  assert.equal(canAssertAbsentFromLidField(lid.boundary, 'seams'), false);

  const repo = makeTempDir('odin-lid-honesty-seams-');
  const outDir = makeTempDir('odin-lid-honesty-seam-cart-');
  try {
    writeFile(path.join(repo, 'kernel/sched/core.c'), lateExportSource);
    writeFile(path.join(repo, 'kernel/sched/secret_core.c'), lateExportSource);
    writeFile(path.join(repo, 'kernel/sched/exports.c'), exportOnlySource);

    const vorRes = indexRepositoryWithVor({
      repoRoot: repo,
      includeRoots: ['kernel'],
      sealedPaths: ['kernel/sched/secret_core.c'],
      scope: 'kern',
    });
    assert.equal(vorRes.truncatedSeamFilesCount, 1, 'only the non-sealed truncated seam file must be counted');

    const coreMod = vorRes.cards.find((c) => c.sig === 'MOD' && c.fields?.file_path === 'kernel/sched/core.c');
    assert.ok(coreMod);
    assert.ok(coreMod.fields.seams.some((s) => s.key === 'ksym:late_after_cap'));
    assert.equal(coreMod.fields.seamsTruncated, true);
    assert.equal(coreMod.fields.seamsKept, coreMod.fields.seams.length);
    assert.ok(coreMod.fields.seamsSeen > coreMod.fields.seamsKept);

    const exportMod = vorRes.cards.find((c) => c.sig === 'MOD' && c.fields?.file_path === 'kernel/sched/exports.c');
    assert.ok(exportMod);
    assert.equal(exportMod.fields.seams.filter((s) => s.kind === 'exports_symbol').length, 45);
    assert.equal(exportMod.fields.seamsTruncated, undefined);

    const secretMod = vorRes.cards.find((c) => c.sig === 'MOD' && c.fields?.file_path === 'kernel/sched/secret_core.c');
    assert.ok(secretMod);
    assert.equal(secretMod.fields.seams, undefined);
    assert.equal(secretMod.fields.seamsTruncated, undefined);
    assert.equal(secretMod.fields.seamsKept, undefined);
    assert.equal(secretMod.fields.seamsSeen, undefined);

    const report = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'kernel_sched',
      outDir,
      includeRoots: ['kernel'],
      sealedPaths: ['kernel/sched/secret_core.c'],
      scope: 'kern',
      disableContinuationSpill: true,
    });
    assert.equal(report.indexStatus, 'TRUNCATED');
    assert.equal(report.seamsTruncated, true);
    assert.equal(report.truncatedSeamFilesCount, 1);
    assert.ok(report.seamsKept < report.seamsSeen);

    const catalog = loadSubsystemCartridgeCatalog(report.romDir);
    assert.ok(catalog);
    assert.equal(catalog.indexStatus, 'TRUNCATED');
    assert.equal(catalog.seamsTruncated, true);
    assert.ok(catalog.exportedKsyms.includes('late_after_cap'), 'kernel_sched exportedKsyms must include late EXPORT_SYMBOL');
    assert.equal(catalog.exportedKsyms.filter((k) => k.startsWith('kept_export_')).length, 45);

    const coreEntry = catalog.files.find((f) => f.filePath === 'kernel/sched/core.c');
    assert.ok(coreEntry);
    assert.equal(coreEntry.seamsTruncated, true);
    assert.equal(coreEntry.seamsKept, coreMod.fields.seamsKept);
    assert.equal(coreEntry.seamsSeen, coreMod.fields.seamsSeen);

    const secretEntry = catalog.files.find((f) => f.filePath === 'kernel/sched/secret_core.c');
    assert.ok(secretEntry);
    assert.equal(secretEntry.seamsTruncated, undefined);
    assert.equal(secretEntry.seamsKept, undefined);
    assert.equal(secretEntry.seamsSeen, undefined);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('LidHonesty #5: UCS Lid honesty labels, guard helpers, Heimdall seal masking, and dual-locale parity', () => {
  const truncatedCard = {
    nuid: 'ODIN-TEC-FAN9-FE-SYD',
    title: 'fanOutNine',
    sig: 'TEC',
    fields: {
      file_path: 'src/fan.ts',
      symbol_name: 'fanOutNine',
      symbol_kind: 'function',
      span: 'src/fan.ts:1-3',
      exported: true,
      calls_preview: 'c0, c1, c2, c3, c4, c5',
      callsPreviewTruncated: true,
      callsTotalCount: 9,
    },
  };
  const lid = extractCognitiveNode(truncatedCard);
  CognitiveNodeViewSchema.parse(lid);
  assert.equal(lid.boundary.indexStatus, 'TRUNCATED');
  assert.equal(lid.boundary.fieldFidelity?.calls_preview, 'LOSSY');
  assert.equal(lid.boundary.fieldFidelity?.symbol_name, 'EXACT');
  assert.deepEqual(lid.boundary.coverage, { checked: 6, total: 9 });
  assert.equal(lid.boundary.answerLabel, 'Lid-only (unconfirmed)');
  assert.equal(canRouteFromLidField(lid.boundary, 'calls_preview'), true);
  assert.equal(canAssertAbsentFromLidField(lid.boundary, 'calls_preview'), false);

  const unindexedCard = {
    nuid: 'ODIN-MOD-UNIDX-FE-SYD',
    title: 'unindexed.c',
    sig: 'MOD',
    fields: { file_path: 'src/unindexed.c' },
    boundary: {
      state: 'open',
      epistemicPermMilli: 1000,
      causalPermMilli: 1000,
      kineticPermMilli: 1000,
      physicalPermMilli: 1000,
      clearance: 'public',
      indexStatus: 'UNINDEXED',
    },
  };
  const unidxLid = extractCognitiveNode(unindexedCard);
  CognitiveNodeViewSchema.parse(unidxLid);
  assert.equal(unidxLid.boundary.indexStatus, 'UNINDEXED');
  assert.equal(unidxLid.boundary.coverage, undefined);
  assert.equal(unidxLid.boundary.answerLabel, 'UNINDEXED');
  assert.equal(isLidEmptyAllowed(unidxLid.boundary.indexStatus), false);
  assert.equal(canAssertAbsentFromLidField(unidxLid.boundary, 'symbol_name'), false);

  assert.equal(resolveLidAnswerLabel({ indexStatus: 'INDEXED', fieldFidelity: 'EXACT' }), 'Lid-exact');
  assert.equal(resolveLidAnswerLabel({ indexStatus: 'TRUNCATED', boxConfirmed: true }), 'Lid-routed, Box-confirmed');
  assert.equal(resolveLidAnswerLabel({ indexStatus: 'TRUNCATED', fieldFidelity: 'LOSSY' }), 'Lid-only (unconfirmed)');
  assert.equal(resolveLidAnswerLabel({ indexStatus: 'INDEXED', stale: true }), 'STALE');
  assert.equal(resolveLidAnswerLabel({ indexStatus: 'UNINDEXED' }), 'UNINDEXED');

  // Heimdall seal projection must not leak coverage, truncation, or internal fieldFidelity
  const engine = createEngine();
  const world = engine.store.getWorld('default');
  world.cards.set('SEALED-HONESTY', {
    id: 'SEALED-HONESTY',
    nuid: 'SEALED-HONESTY',
    title: 'Sealed Module',
    type: 'MOD',
    sig: 'MOD',
    tags: [],
    content: 'secret internals',
    fields: {
      file_path: 'subsys/secret_big.c',
      symbolsTruncated: true,
      symbolsKept: 512,
      symbolsSeen: 600,
    },
    boundary: {
      state: 'sealed',
      epistemicPermMilli: 0,
      causalPermMilli: 250,
      kineticPermMilli: 250,
      physicalPermMilli: 0,
      clearance: 'public',
      summaryDigest: 'Sealed module',
      indexStatus: 'TRUNCATED',
      coverage: { checked: 10, total: 20 },
      fieldFidelity: { calls_preview: 'LOSSY', secret_field: 'EXACT' },
    },
    version: 1,
  });
  world.epistemicEvents.push({
    id: 'ev-obs-sealed-honesty',
    kind: 'observed',
    observerNuid: 'outsider:npc',
    subjectNuid: 'SEALED-HONESTY',
    tick: 1,
  });
  const sealedView = projectCognitiveNodeForObserver(world, 'SEALED-HONESTY', {
    observer: 'outsider:npc',
    role: 'npc-agent',
  });
  assert.ok(sealedView);
  assert.equal(sealedView.boundary.coverage, undefined);
  assert.equal(Object.keys(sealedView.boundary.fieldFidelity ?? {}).length, 0);
  assert.equal(sealedView.boundary.rolledUpTbdCount, 0);
  assert.equal(sealedView.boundary.indexStatus, 'INDEXED');

  // Dual-locale byte-identical parity check
  const script = `
    import { extractCFileAst } from ${JSON.stringify(storePkgUrl)};
    import { extractCognitiveNode } from ${JSON.stringify(corePkgUrl)};
    const src = Array.from({ length: 140 }, (_, i) => '#define INIT_M_' + i + '(x) ((x) + ' + i + ')').join('\\n') + '\\n';
    const ast = extractCFileAst('include/InitHeader.h', src);
    const lid = extractCognitiveNode({
      nuid: 'ODIN-MOD-LOCALE-FE-SYD',
      title: 'InitHeader.h',
      sig: 'MOD',
      fields: {
        file_path: 'include/InitHeader.h',
        symbolsTruncated: ast.symbolsTruncated,
        symbolsKept: ast.symbolsKept,
        symbolsSeen: ast.symbolsSeen,
      },
    });
    process.stdout.write(JSON.stringify({ ast, lid }));
  `;
  const runLocale = (locale) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: locale, LANG: locale },
    });
  assert.equal(runLocale('C'), runLocale('tr_TR.UTF-8'));
});
