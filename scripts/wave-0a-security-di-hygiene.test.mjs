// @target: /scripts/wave-0a-security-di-hygiene.test.mjs | @lang: javascript | @theory: Fail-Closed Security, Strict DI Isolation, Lazy Allocation & Linear Locale-Safe Hygiene
// @intent: Verify Wave 0A (RT-02, RT-03, RT-12, RT-15, RT-16, RT-17) with strictly synthetic repo-agnostic fixtures under the 96 MB heap gate and dual-locale byte parity.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  CognitiveSymbolTable,
  NodeBoundaryTable,
  createBlankYggdrasilLexicon,
  defaultPermsForBoundaryState,
  observerClearanceRank,
  requiredClearanceRank,
  toAsciiLower,
} from '../packages/core/dist/index.js';
import { isContainerVisibleToObserver } from '../packages/core-store-json/dist/index.js';
import { buildGeriFrekiVector } from '../packages/linguistics/dist/index.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const coreUrl = pathToFileURL(path.join(rootDir, 'packages/core/dist/index.js')).href;
const lingUrl = pathToFileURL(path.join(rootDir, 'packages/linguistics/dist/index.js')).href;

function runNodeSubprocess(code, envOverride = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-w0a-sub-'));
  const scriptPath = path.join(tmpDir, 'probe.mjs');
  try {
    fs.writeFileSync(scriptPath, code, 'utf8');
    return spawnSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', scriptPath],
      {
        cwd: rootDir,
        encoding: 'utf8',
        env: { ...process.env, ...envOverride },
      },
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

test('Wave 0A (RT-02): fail-closed observerClearanceRank and requiredClearanceRank across seams and export lenses', () => {
  const unknownInputs = ['', 'unknown', 'ADMIN_OVERRIDE', '__proto__', null, undefined, 99];
  for (const raw of unknownInputs) {
    assert.equal(observerClearanceRank(raw), 0, `observerClearanceRank(${String(raw)}) must downgrade to public (0)`);
    assert.equal(requiredClearanceRank(raw), 3, `requiredClearanceRank(${String(raw)}) must escalate to author-only (3)`);
  }

  assert.equal(observerClearanceRank('public'), 0);
  assert.equal(observerClearanceRank('known-to-related'), 1);
  assert.equal(observerClearanceRank('hidden'), 2);
  assert.equal(observerClearanceRank('author-only'), 3);

  assert.equal(requiredClearanceRank('public'), 0);
  assert.equal(requiredClearanceRank('known-to-related'), 1);
  assert.equal(requiredClearanceRank('hidden'), 2);
  assert.equal(requiredClearanceRank('author-only'), 3);

  const sym = new CognitiveSymbolTable();
  const bnd = new NodeBoundaryTable();
  const a = sym.internEntity('box:a');
  const b = sym.internEntity('box:b');
  const lca = sym.internEntity('cartridge:root');
  bnd.registerEnvelopeSeam(a, b, lca, 'known-to-related');
  assert.equal(bnd.hasEnvelopeSeam(a, b, lca, 'ADMIN_OVERRIDE'), false);
  assert.equal(bnd.hasEnvelopeSeam(a, b, lca, 'known-to-related'), true);

  assert.equal(
    isContainerVisibleToObserver(
      { boundary: { state: 'open', ...defaultPermsForBoundaryState('open'), clearance: 'known-to-related' } },
      'ADMIN_OVERRIDE',
    ),
    false,
  );
  assert.equal(
    isContainerVisibleToObserver(
      { boundary: { state: 'open', ...defaultPermsForBoundaryState('open'), clearance: 'UNKNOWN_LEVEL' } },
      'hidden',
    ),
    false,
  );
});

test('Wave 0A (RT-03): zero hidden global-singleton reads across Bragi, GeriFreki, and Saga with dual-locale byte parity', () => {
  const probe = `
    import { createBlankYggdrasilLexicon, isDefaultYggdrasilLexiconInitialized } from ${JSON.stringify(coreUrl)};
    import {
      GeriFrekiIndex,
      analyzeProseWithSaga,
      buildGeriFrekiVector,
      buildYggdrasilBragiGrammar,
      chooseIngestSig,
      expandBragiGrammar,
      inferNounChunkSig,
      isJunkEntityName,
      synthesizeCognitiveThesisFromCluster,
      synthesizeGroundedResponse,
      synthesizeMultiSentenceResponse,
      synthesizeScoredSentence,
    } from ${JSON.stringify(lingUrl)};

    const lex = createBlankYggdrasilLexicon();
    lex.registerSynsetOverlay([
      {
        id: 'widget.n.01',
        lemma: 'widget',
        pos: 'NOUN',
        gloss: 'synthetic test artifact',
        sig: 'ITM',
        hypernymId: 'entity.n.01',
        hyponymIds: [],
        meronymPartIds: [],
        holonymIds: [],
        synonyms: ['gizmo'],
        antonyms: [],
        inflections: ['widgets'],
        tags: ['artifact'],
        contextCueTags: [],
        status: 'verified',
        provenance: 'authored',
      },
      {
        id: 'calibrate.v.01',
        lemma: 'calibrate',
        pos: 'VERB',
        gloss: 'adjust a neutral gauge',
        sig: 'ACT',
        hypernymId: 'act.v.01',
        hyponymIds: [],
        meronymPartIds: [],
        holonymIds: [],
        synonyms: [],
        antonyms: [],
        inflections: ['calibrates', 'calibrated', 'calibrating'],
        tags: ['action'],
        contextCueTags: [],
        status: 'verified',
        provenance: 'authored',
      },
      {
        id: 'steady.a.01',
        lemma: 'steady',
        pos: 'ADJ',
        gloss: 'remaining stable over time',
        sig: 'CPT',
        hypernymId: 'attribute.a.01',
        hyponymIds: [],
        meronymPartIds: [],
        holonymIds: [],
        synonyms: ['stable'],
        antonyms: ['fragile'],
        inflections: [],
        tags: ['quality'],
        contextCueTags: [],
        status: 'verified',
        provenance: 'authored',
      },
    ]);

    const exp = expandBragiGrammar(
      { origin: '#lex:sig=ITM# #verb.ed# #verb.ing# #verb.s#', verb: 'calibrate' },
      'origin',
      7,
      {},
      { lexicon: lex },
    );
    const gram = buildYggdrasilBragiGrammar({ focusTerms: ['widget'], lexicon: lex });
    const scored = synthesizeScoredSentence({
      focusTerm: 'widget',
      targetSig: 'ITM',
      promptText: 'The steady widget calibrates gauges.',
      seed: 7,
      lexicon: lex,
    });
    const multi = synthesizeMultiSentenceResponse({
      focalTitle: 'widget',
      promptText: 'The steady widget calibrates gauges.',
      seed: 7,
      lexicon: lex,
    });
    const thesis = synthesizeCognitiveThesisFromCluster(
      {
        clusterId: 'c1',
        kind: 'convergent_bridge',
        focalNodes: [
          { id: 'n1', title: 'widget', sig: 'ITM', epistemicRole: 'evidence' },
          { id: 'n2', title: 'gauge', sig: 'ITM', epistemicRole: 'evidence' },
        ],
        dominantSig: 'ITM',
        sharedAnchors: ['widget'],
        tensionTokens: [],
        proposedThesisTitle: 'Widget Calibration',
        proposedThesisSig: 'CPT',
        proposedThesisSummary: 'Widgets calibrate gauges reliably.',
        proposedThesisTags: ['synthetic'],
        proposedLoreScript: '[[widget]] >>causes>> [[calibration]]',
        confidence: 0.9,
      },
      { seed: 7, lexicon: lex },
    );
    const grounded = synthesizeGroundedResponse({
      loreContextText: '@LORE_CONTEXT 1\\n[WIDGET] (ITM) :: steady',
      seed: 7,
      lexicon: lex,
    });
    const vec = buildGeriFrekiVector('steady widget calibrates', { lexicon: lex, viewScopeDigest: 'scope-a' });
    const idx = new GeriFrekiIndex({ lexicon: lex, viewScopeDigest: 'scope-a' });
    idx.upsert('N1', 'Widget', 'The steady widget calibrates gauges.');
    const hits = idx.search('widget', 3);

    const saga = analyzeProseWithSaga('Alice calibrated the steady Widget in North Station.', { lexicon: lex });
    const sig = chooseIngestSig('Widget', 'The widget calibrates gauges.', { lexicon: lex });
    const junk = isJunkEntityName('Widget', { lexicon: lex });
    const chunkSig = inferNounChunkSig('Widget', 'widget', undefined, { lexicon: lex });

    const initializedAfter = isDefaultYggdrasilLexiconInitialized();
    console.log(JSON.stringify({
      initializedAfter,
      exp: exp.text,
      gramKeys: Object.keys(gram).sort(),
      scored: scored.text,
      multi: multi.text,
      thesis: thesis.thesisStatement,
      grounded: grounded.text,
      vec: Array.from(vec.vector),
      hits,
      sagaEntities: saga.entities.map((e) => ({ name: e.name, sig: e.sig })),
      sig,
      junk,
      chunkSig,
    }));
  `;

  const cRun = runNodeSubprocess(probe, { LC_ALL: 'C', LANG: 'C' });
  const trRun = runNodeSubprocess(probe, { LC_ALL: 'tr_TR.UTF-8', LANG: 'tr_TR.UTF-8' });
  assert.equal(cRun.status, 0, cRun.stderr);
  assert.equal(trRun.status, 0, trRun.stderr);
  assert.equal(Buffer.compare(Buffer.from(cRun.stdout, 'utf8'), Buffer.from(trRun.stdout, 'utf8')), 0);

  const parsed = JSON.parse(cRun.stdout);
  assert.equal(
    parsed.initializedAfter,
    false,
    'DI-injected Bragi, GeriFreki, and Saga calls must never initialize the global default lexicon',
  );
  assert.ok(parsed.exp.includes('calibrated'));
  assert.ok(parsed.exp.includes('calibrating'));
  assert.ok(parsed.exp.includes('calibrates'));
  assert.equal(parsed.hits.length, 1);
});

test('Wave 0A (RT-12): DEFAULT_YGGDRASIL_LEXICON stays lazily uninitialized on @workspace/core import', () => {
  const probe = `
    import {
      getDefaultYggdrasilLexicon,
      isDefaultYggdrasilLexiconInitialized,
    } from ${JSON.stringify(coreUrl)};
    const beforeInit = isDefaultYggdrasilLexiconInitialized();
    const heapBefore = process.memoryUsage().heapUsed;
    const lex = getDefaultYggdrasilLexicon();
    const afterInit = isDefaultYggdrasilLexiconInitialized();
    const heapAfter = process.memoryUsage().heapUsed;
    console.log(JSON.stringify({ beforeInit, afterInit, size: lex.size, heapDeltaBytes: heapAfter - heapBefore }));
  `;
  const run = runNodeSubprocess(probe);
  assert.equal(run.status, 0, run.stderr);
  const res = JSON.parse(run.stdout);
  assert.equal(res.beforeInit, false, 'default lexicon must not allocate eagerly at import time');
  assert.equal(res.afterInit, true);
  assert.ok(res.size > 0);
});

test('Wave 0A (RT-15): buildGeriFrekiVector throws VECTOR_SCRATCH_REENTRANCY on re-entrant call and recovers cleanly', () => {
  const fakeLex = {
    resolveInheritedSigAndTags() {
      return buildGeriFrekiVector('nested', { lexicon: fakeLex });
    },
  };
  assert.throws(
    () => buildGeriFrekiVector('outer', { lexicon: fakeLex }),
    /VECTOR_SCRATCH_REENTRANCY/,
  );

  // Subsequent normal call must succeed (flag reset in finally)
  const cleanLex = createBlankYggdrasilLexicon();
  const okVec = buildGeriFrekiVector('outer recovery', { lexicon: cleanLex });
  assert.ok(okVec.normSq > 0);
});

test('Wave 0A (RT-16): toAsciiLower preserves Turkish dotted capital İ (U+0130) without multi-code-unit expansion', () => {
  const input = 'MOD_ITEM_İSTANBUL_API';
  const expected = 'mod_item_İstanbul_api';
  const probe = `
    import { compareCodeUnit, createBlankYggdrasilLexicon, toAsciiLower } from ${JSON.stringify(coreUrl)};
    const out = toAsciiLower(${JSON.stringify(input)});
    const lex = createBlankYggdrasilLexicon();
    lex.registerSynsetOverlay([
      {
        id: 'İSTANBUL_HUB.n.01',
        lemma: 'hub',
        pos: 'NOUN',
        gloss: 'test node',
        sig: 'LOC',
        hypernymId: null,
        hyponymIds: [],
        meronymPartIds: [],
        holonymIds: [],
        synonyms: [],
        antonyms: [],
        inflections: [],
        tags: [],
        contextCueTags: [],
      },
      {
        id: 'ALPHA_HUB.n.01',
        lemma: 'alpha',
        pos: 'NOUN',
        gloss: 'test node',
        sig: 'LOC',
        hypernymId: null,
        hyponymIds: [],
        meronymPartIds: [],
        holonymIds: [],
        synonyms: [],
        antonyms: [],
        inflections: [],
        tags: [],
        contextCueTags: [],
      },
    ]);
    const ids = lex.listSynsets().map((s) => s.id).sort(compareCodeUnit);
    console.log(JSON.stringify({ out, len: out.length, ids }));
  `;
  const cRun = runNodeSubprocess(probe, { LC_ALL: 'C', LANG: 'C' });
  const trRun = runNodeSubprocess(probe, { LC_ALL: 'tr_TR.UTF-8', LANG: 'tr_TR.UTF-8' });
  assert.equal(cRun.status, 0, cRun.stderr);
  assert.equal(trRun.status, 0, trRun.stderr);
  assert.equal(cRun.stdout, trRun.stdout);
  const parsed = JSON.parse(cRun.stdout);
  assert.equal(parsed.out, expected);
  assert.equal(parsed.len, input.length, 'U+0130 must not expand to i + U+0307');
  assert.equal(toAsciiLower(input), expected);
});

test('Wave 0A (RT-17): pruneSyntheticStubs removes stubs in linear O(N) pass with zero dangling links', () => {
  const lex = createBlankYggdrasilLexicon();
  const nodes = [
    {
      id: 'entity.n.01',
      lemma: 'entity',
      pos: 'NOUN',
      gloss: 'synthetic root entity',
      sig: 'CPT',
      hypernymId: null,
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: ['root'],
      contextCueTags: [],
      status: 'verified',
      provenance: 'seed',
    },
  ];
  for (let i = 0; i < 50; i += 1) {
    nodes.push({
      id: `stub_${i}.part`,
      lemma: `stub${i}`,
      pos: 'NOUN',
      gloss: `Component/phase of node_${i}`,
      sig: 'CPT',
      hypernymId: i > 0 && i % 5 === 0 ? `stub_${i - 1}.part` : 'entity.n.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: [],
      contextCueTags: [],
      status: 'tbd',
    });
  }
  for (let i = 0; i < 150; i += 1) {
    const stubRef = `stub_${i % 50}.part`;
    nodes.push({
      id: `item_${i}.n.01`,
      lemma: `item${i}`,
      pos: 'NOUN',
      gloss: `Verified item ${i}`,
      sig: 'ITM',
      hypernymId: i < 50 ? stubRef : 'entity.n.01',
      hyponymIds: [],
      meronymPartIds: [stubRef],
      holonymIds: [stubRef],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: [],
      contextCueTags: [],
      status: 'verified',
      provenance: 'authored',
    });
  }
  lex.registerSynsetOverlay(nodes);
  const { removedIds } = lex.pruneSyntheticStubs();
  assert.equal(removedIds.length, 50);

  const liveIds = new Set(lex.listSynsets().map((s) => s.id));
  for (const s of lex.listSynsets()) {
    if (s.hypernymId) {
      assert.equal(liveIds.has(s.hypernymId), true, `dangling hypernymId ${s.hypernymId} on ${s.id}`);
    }
    for (const mid of s.meronymPartIds) {
      assert.equal(liveIds.has(mid), true, `dangling meronymPartId ${mid} on ${s.id}`);
    }
    for (const hid of s.holonymIds) {
      assert.equal(liveIds.has(hid), true, `dangling holonymId ${hid} on ${s.id}`);
    }
  }
});
