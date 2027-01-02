// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/wave-1-cow-overlay-lca-swarm.test.mjs | @lang: javascript | @theory: Copy-on-Write Overlay Non-Interference, LCA Cache Safety, Swarm View & Milli Seam
// @intent: Verify Wave 1 hardening (RT-01, RT-04, RT-05, RT-14) with zero hidden base mutation, disconnected-tree cache refusal, zero full-graph swarm cloning, and dual-locale integer seam parity.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const coreUrl = pathToFileURL(path.join(rootDir, 'packages', 'core', 'dist', 'index.js')).href;
const lingUrl = pathToFileURL(path.join(rootDir, 'packages', 'linguistics', 'dist', 'index.js')).href;

const corePkg = await import(coreUrl);
const lingPkg = await import(lingUrl);

const {
  YggdrasilLexicalGraph,
  LexicalOverlayView,
  MAX_OVERLAY_CHAIN_DEPTH,
  ScopedOverlayPostingCache,
  buildOverlayPostingCacheKey,
  findLowestCommonAncestor,
  defaultPermsForBoundaryState,
  quantizeToMilliInt,
  quantizeUnitScoreToMilliInt,
  multiplyMilliInt,
} = corePkg;

const {
  buildGeriFrekiVector,
  GeriFrekiIndex,
  synthesizeScoredSentence,
} = lingPkg;

function openBnd(clearance = 'public') {
  return {
    state: 'open',
    ...defaultPermsForBoundaryState('open'),
    clearance,
  };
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

function sha256Vector(vec) {
  return crypto.createHash('sha256').update(Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength)).digest('hex');
}

test('Wave 1 (RT-01): LexicalOverlayView copy-on-write non-interference across ViewA, ViewB, sealed parent layer, and shared base', () => {
  const base = new YggdrasilLexicalGraph();
  const rootId = 'entity.n.01';
  const baseRootBefore = base.getSynset(rootId);
  assert.ok(baseRootBefore, 'expected base root synset entity.n.01');
  const baseRootHypsBefore = [...baseRootBefore.hyponymIds];
  const baseSizeBefore = base.size;

  const viewA = new LexicalOverlayView(base, {
    observerClearance: 'public',
    containerId: 'container:view_a',
    boundary: openBnd('public'),
  });
  const viewB = new LexicalOverlayView(base, {
    observerClearance: 'hidden',
    containerId: 'container:view_b',
    boundary: {
      state: 'permeable',
      ...defaultPermsForBoundaryState('permeable'),
      clearance: 'hidden',
    },
  });

  // Also verify sealed parent layer never leaks into a public child view (ViewC)
  const sealedParent = new LexicalOverlayView(base, {
    observerClearance: 'author-only',
    containerId: 'container:sealed_parent',
    boundary: sealedBnd('author-only'),
  });
  const viewC = sealedParent.forkChildView({
    observerClearance: 'public',
    containerId: 'container:view_c_public',
    boundary: openBnd('public'),
  });

  const sampleText = 'The lantern stands quietly near the harbor dock.';
  const viewAHypsBefore = [...viewA.getSynset(rootId).hyponymIds];
  const viewASizeBefore = viewA.size;
  const viewAPoolBefore = [...viewA.queryLexicalPool('entity.hyponyms')];
  const viewASentBefore = synthesizeScoredSentence({
    focusTitle: 'lantern',
    targetSig: 'ITM',
    contextText: sampleText,
    seed: 'wave1-rt01',
    lexicon: viewA,
  }).text;
  const viewAVecBefore = sha256Vector(buildGeriFrekiVector(sampleText, { lexicon: viewA }).vector);

  const secretNodeB = {
    id: 'clandestine_cipher.n.01',
    lemma: 'clandestine_cipher',
    pos: 'NOUN',
    gloss: 'Hidden cipher fixture strictly visible inside ViewB.',
    sig: 'LOR',
    hypernymId: rootId,
    hyponymIds: [],
    meronymPartIds: [],
    holonymIds: [],
    synonyms: ['shadowcode'],
    antonyms: [],
    inflections: [],
    tags: ['secret-fixture'],
    contextCueTags: ['cipher'],
    status: 'provisional',
    provenance: 'test:view_b',
  };

  const secretParentNode = {
    ...secretNodeB,
    id: 'vaulted_beacon.n.01',
    lemma: 'vaulted_beacon',
    synonyms: ['sealedmark'],
    provenance: 'test:sealed_parent',
  };

  // Mutate ViewB and sealedParent ONLY
  const regB = viewB.registerSynsetOverlay([secretNodeB]);
  assert.equal(regB.added, 1);
  const regSealed = sealedParent.registerSynsetOverlay([secretParentNode]);
  assert.equal(regSealed.added, 1);

  // ViewB MUST see its own added child and updated parent hyponyms
  assert.ok(viewB.getSynset('clandestine_cipher.n.01'));
  assert.ok(viewB.getSynset(rootId).hyponymIds.includes('clandestine_cipher.n.01'));
  assert.ok(viewB.queryLexicalPool('entity.hyponyms').includes('clandestine cipher'));
  assert.equal(viewB.size, baseSizeBefore + 1);

  // Shared base MUST be completely untouched (zero in-place push or index bleed)
  assert.deepEqual(base.getSynset(rootId).hyponymIds, baseRootHypsBefore);
  assert.equal(base.size, baseSizeBefore);
  assert.equal(base.getSynset('clandestine_cipher.n.01'), undefined);
  assert.equal(base.getSynset('vaulted_beacon.n.01'), undefined);

  // ViewA MUST show ZERO change across hyponyms, size, queryLexicalPool, Bragi, and GeriFreki vector hash
  assert.deepEqual(viewA.getSynset(rootId).hyponymIds, viewAHypsBefore);
  assert.equal(viewA.size, viewASizeBefore);
  assert.deepEqual(viewA.queryLexicalPool('entity.hyponyms'), viewAPoolBefore);
  assert.equal(
    synthesizeScoredSentence({
      focusTitle: 'lantern',
      targetSig: 'ITM',
      contextText: sampleText,
      seed: 'wave1-rt01',
      lexicon: viewA,
    }).text,
    viewASentBefore,
  );
  assert.equal(sha256Vector(buildGeriFrekiVector(sampleText, { lexicon: viewA }).vector), viewAVecBefore);

  // Public child ViewC under sealedParent MUST see ZERO sealed synsets or hyponyms
  assert.equal(viewC.getSynset('vaulted_beacon.n.01'), undefined);
  assert.equal(viewC.getSynset(rootId).hyponymIds.includes('vaulted_beacon.n.01'), false);
  assert.equal(viewC.size, baseSizeBefore);

  // Base registerSynsetOverlay itself must also clone-on-write parent hyponymIds (never mutate prior ref)
  const parentRefBefore = base.peekSynset(rootId);
  const hypsRefBefore = parentRefBefore.hyponymIds;
  const hypsSnapshotBefore = [...hypsRefBefore];
  base.registerSynsetOverlay([{ ...secretNodeB, id: 'cow_check_node.n.01', lemma: 'cow_check_node' }]);
  assert.deepEqual(hypsRefBefore, hypsSnapshotBefore, 'old parent.hyponymIds array reference must remain immutable');
  assert.ok(base.peekSynset(rootId).hyponymIds.includes('cow_check_node.n.01'));
});

test('Wave 1 (RT-04): disconnected-tree LCA refuses caching, scopes keys by rank+chain digest, and caps chain depth at 4', () => {
  const parents = new Map([
    ['tree_x:root', null],
    ['tree_x:child', 'tree_x:root'],
    ['tree_y:root', null],
    ['tree_y:child', 'tree_y:root'],
    ['vault:shared', null],
    ['vault:a', 'vault:shared'],
    ['vault:b', 'vault:shared'],
  ]);
  const parentOf = (id) => (parents.has(id) ? parents.get(id) : null);

  const disc = findLowestCommonAncestor('tree_x:child', 'tree_y:child', parentOf);
  assert.equal(disc.lcaId, null);
  assert.equal(disc.isSiblingBranch, true);

  const cache = new ScopedOverlayPostingCache(16);
  const xParams = {
    lcaId: disc.lcaId,
    observerClearance: 'public',
    layers: [{ containerId: 'tree_x:child', boundary: openBnd('public'), digest: 'dig-x' }],
  };
  const yParams = {
    lcaId: disc.lcaId,
    observerClearance: 'public',
    layers: [{ containerId: 'tree_y:child', boundary: openBnd('public'), digest: 'dig-y' }],
  };

  const xKey = buildOverlayPostingCacheKey(xParams);
  assert.equal(xKey.cacheable, false);
  assert.equal(xKey.cacheKey, null);
  assert.equal(xKey.rejectedReason, 'DISCONNECTED_ROOTS');
  assert.equal(cache.set(xParams, ['secret-x']), false);
  assert.equal(cache.get(xParams), undefined);
  assert.equal(cache.get(yParams), undefined);
  assert.equal(cache.size, 0);

  // Connected tree keys vary by clearance rank and exclude unauthorized sealed layers
  const conn = findLowestCommonAncestor('vault:a', 'vault:b', parentOf);
  assert.equal(conn.lcaId, 'vault:shared');
  const mixedLayers = [
    { containerId: 'vault:shared', boundary: openBnd('public'), digest: 'd0' },
    { containerId: 'vault:secret', boundary: sealedBnd('author-only'), digest: 'd-secret' },
  ];
  const pubKey = buildOverlayPostingCacheKey({
    lcaId: conn.lcaId,
    observerClearance: 'public',
    layers: mixedLayers,
  });
  const authKey = buildOverlayPostingCacheKey({
    lcaId: conn.lcaId,
    observerClearance: 'author-only',
    layers: mixedLayers,
  });
  assert.equal(pubKey.cacheable, true);
  assert.equal(authKey.cacheable, true);
  assert.notEqual(pubKey.cacheKey, authKey.cacheKey);
  assert.deepEqual(pubKey.authorizedLayerIds, ['vault:shared']);
  assert.deepEqual(authKey.authorizedLayerIds, ['vault:shared', 'vault:secret']);
  assert.equal(cache.set({ lcaId: conn.lcaId, observerClearance: 'public', layers: mixedLayers }, ['pub-only']), true);
  assert.equal(cache.get({ lcaId: conn.lcaId, observerClearance: 'author-only', layers: mixedLayers }), undefined);

  // Overlay chain walk depth cap = 4
  assert.equal(MAX_OVERLAY_CHAIN_DEPTH, 4);
  const sixLayers = Array.from({ length: 6 }, (_, i) => ({
    containerId: `layer:${i}`,
    boundary: openBnd('public'),
    digest: `d${i}`,
  }));
  const capped = buildOverlayPostingCacheKey({
    lcaId: conn.lcaId,
    observerClearance: 'public',
    layers: sixLayers,
  });
  assert.equal(capped.truncatedByDepthCap, true);
  assert.equal(capped.authorizedLayerIds.length, 4);
  assert.deepEqual(capped.authorizedLayerIds, ['layer:0', 'layer:1', 'layer:2', 'layer:3']);
});

test('Wave 1 (RT-05): runLexicalSpeculativeSwarm evaluates 5 candidates on thin overlay views with zero full-graph snapshot clones', () => {
  const lex = new YggdrasilLexicalGraph();
  const baseSize = lex.size;

  let exportSnapshotCalls = 0;
  const origExport = lex.exportSnapshot.bind(lex);
  lex.exportSnapshot = (...args) => {
    exportSnapshotCalls += 1;
    return origExport(...args);
  };

  const candidates = [
    {
      branchId: 'invalid-cycle',
      lemma: 'borzoi',
      pos: 'NOUN',
      gloss: 'Self-cycle rejected branch.',
      hypernymId: 'borzoi',
    },
    {
      branchId: 'invalid-pos',
      lemma: 'borzoi',
      pos: 'NOUN',
      gloss: 'POS mismatch rejected branch.',
      hypernymId: 'run.v.01',
    },
    {
      branchId: 'invalid-antonym',
      lemma: 'borzoi',
      pos: 'NOUN',
      gloss: 'Antonym clash rejected branch.',
      hypernymId: 'animal.n.01',
      synonyms: ['sighthound'],
      antonyms: ['sighthound'],
    },
    {
      branchId: 'invalid-meronym',
      lemma: 'borzoi',
      pos: 'NOUN',
      gloss: 'Meronym inversion rejected branch.',
      hypernymId: 'dog.n.01',
      meronymParts: ['animal'],
    },
    {
      branchId: 'valid-winner',
      lemma: 'borzoi',
      pos: 'NOUN',
      gloss: 'Tall slender sighthound bred for coursing across open plains.',
      hypernymId: 'dog.n.01',
      meronymParts: ['coat', 'muzzle'],
      materializeMeronymStubs: false,
      synonyms: ['russian_wolfhound'],
    },
  ];

  const swarmRes = lex.runLexicalSpeculativeSwarm('borzoi', candidates, { batchId: 'wave1-rt05-swarm' });
  assert.equal(exportSnapshotCalls, 0, 'runLexicalSpeculativeSwarm must NOT clone full graph via exportSnapshot()');
  assert.equal(swarmRes.branches.length, 5);
  assert.equal(swarmRes.winner?.branchId, 'valid-winner');
  assert.equal(swarmRes.rejectedBranches.length, 4);
  assert.ok(lex.getSynset(swarmRes.winner.committedSynsetId));
  assert.equal(lex.size, baseSize + 1, 'only the single winning candidate should commit to base canon');
  const heapMb = process.memoryUsage().heapUsed / (1024 * 1024);
  assert.ok(heapMb < 90, `expected heap well under 96 MB budget, got ${heapMb.toFixed(1)} MB`);
});

test('Wave 1 (RT-14): integer/milli quantization seam invariants and dual-locale byte parity', () => {
  assert.equal(quantizeToMilliInt(0.72), 720);
  assert.equal(quantizeToMilliInt(-0.0001), 0);
  assert.equal(quantizeToMilliInt(NaN, 0, 1000), 0);
  assert.equal(quantizeUnitScoreToMilliInt(1.234), 1000);
  assert.equal(quantizeUnitScoreToMilliInt(-0.5), 0);
  assert.equal(quantizeUnitScoreToMilliInt(0.7195), 720);
  assert.equal(multiplyMilliInt(800, 550), 440);
  assert.equal(multiplyMilliInt(1000, 450), 450);

  const parityScript = `
    import { YggdrasilLexicalGraph, quantizeToMilliInt, quantizeUnitScoreToMilliInt, multiplyMilliInt } from ${JSON.stringify(coreUrl)};
    import { GeriFrekiIndex } from ${JSON.stringify(lingUrl)};
    const lex = new YggdrasilLexicalGraph();
    const text = 'Iron lantern beside the dark harbor dock.';
    const sigs = lex.scoreTextSigAffinities(text);
    const slot = lex.scoreCandidateWordsForSlot({ pos: 'ADJ', targetSig: 'ITM', contextTokens: ['lantern', 'iron'], limit: 4 });
    const gf = new GeriFrekiIndex({ lexicon: lex });
    gf.upsert('N1', 'Harbor Lantern', 'An iron lantern flickers beside the dock.');
    gf.upsert('N2', 'Timber Bridge', 'Weathered planks cross the narrow canal.');
    const hits = gf.search('iron harbor lantern', 3, { lexicon: lex });
    process.stdout.write(JSON.stringify({
      q: [quantizeToMilliInt(0.7195), quantizeUnitScoreToMilliInt(0.72), multiplyMilliInt(720, 550)],
      sigs: sigs.map((s) => ({ sig: s.sig, scoreMilli: s.scoreMilli })),
      slot: slot.map((c) => ({ lemma: c.lemma, scoreMilli: c.scoreMilli })),
      hits,
    }));
  `;
  const runLocale = (loc) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', parityScript], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: loc, LANG: loc },
    });

  const outC = runLocale('C');
  const outTr = runLocale('tr_TR.UTF-8');
  assert.equal(outC, outTr, 'quantized milli seams must produce byte-identical output across C and tr_TR.UTF-8');
  const parsed = JSON.parse(outC);
  assert.ok(parsed.sigs.every((s) => Number.isInteger(s.scoreMilli)));
  assert.ok(parsed.slot.every((c) => Number.isInteger(c.scoreMilli)));
  assert.ok(parsed.hits.every((h) => Number.isInteger(h.scoreMilli)));
});
