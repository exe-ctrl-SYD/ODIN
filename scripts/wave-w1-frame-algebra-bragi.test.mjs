// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/wave-w1-frame-algebra-bragi.test.mjs | @lang: javascript | @theory: Sparse Relational Frame Algebra, Bragi-Tracery Selectors & GeriFreki Hash Invariance
// @intent: Verify Wave W1 (White-Team Doc 1 Concept 3 + skippedTbdIds receipt) with v1 snapshot compatibility, integer milli clamping, frame proposal validation, #ygg:...# selectors, overlay clearance non-interference, skippedTbdIds cap/sort, opt-in f: vector features, dual-locale byte parity, and MCP tools/list ceilings.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const coreUrl = pathToFileURL(path.join(rootDir, 'packages', 'core', 'dist', 'index.js')).href;
const lingUrl = pathToFileURL(path.join(rootDir, 'packages', 'linguistics', 'dist', 'index.js')).href;
const mcpUrl = pathToFileURL(path.join(rootDir, 'packages', 'mcp', 'dist', 'index.js')).href;

const corePkg = await import(coreUrl);
const lingPkg = await import(lingUrl);
const mcpPkg = await import(mcpUrl);

const {
  YggdrasilLexicalGraph,
  LexicalOverlayView,
  isDefaultYggdrasilLexiconInitialized,
  defaultPermsForBoundaryState,
  clampRegisterIntensityMilli,
  normalizeLexicalRegister,
  compareCodeUnit,
} = corePkg;

const {
  MAX_BRAGI_SKIPPED_TBD_IDS,
  expandBragiGrammar,
  buildYggdrasilBragiGrammar,
  synthesizeScoredSentence,
  synthesizeMultiSentenceResponse,
  synthesizeCognitiveThesisFromCluster,
  buildGeriFrekiVector,
  GeriFrekiIndex,
} = lingPkg;

const { createHeadlessOdinSession, createOdinMcpServer } = mcpPkg;

function sha256Vector(vec) {
  return crypto.createHash('sha256').update(Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength)).digest('hex');
}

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

function buildFrameFixtureLexicon() {
  const lex = new YggdrasilLexicalGraph();
  const baseNodes = [
    {
      id: 'weaken.v.01',
      lemma: 'weaken',
      pos: 'VERB',
      gloss: 'Reduce structural strength or integrity.',
      sig: 'CPT',
      hypernymId: 'act.v.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: ['strengthen'],
      inflections: ['weakens', 'weakened', 'weakening'],
      tags: ['state-change'],
      contextCueTags: ['stress'],
      status: 'verified',
      provenance: 'test:w1',
    },
    {
      id: 'join.v.01',
      lemma: 'join',
      pos: 'VERB',
      gloss: 'Connect two separate parts into a single assembly.',
      sig: 'TEC',
      hypernymId: 'act.v.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: ['bind'],
      antonyms: [],
      inflections: ['joins', 'joined', 'joining'],
      tags: ['assembly'],
      contextCueTags: ['part'],
      status: 'verified',
      provenance: 'test:w1',
    },
    {
      id: 'bond_ready.a.01',
      lemma: 'bond_ready',
      pos: 'ADJ',
      gloss: 'Prepared for stable attachment or sealing.',
      sig: 'TEC',
      hypernymId: 'state_property.a.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: ['assembly'],
      contextCueTags: ['part'],
      status: 'verified',
      provenance: 'test:w1',
    },
    {
      id: 'fracture.v.01',
      lemma: 'fracture',
      pos: 'VERB',
      gloss: 'Crack or split under mechanical stress.',
      sig: 'MEC',
      hypernymId: 'act.v.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: ['fractures', 'fractured', 'fracturing'],
      tags: ['stress'],
      contextCueTags: ['crack'],
      arity: 2,
      preconditions: ['under_load'],
      effects: ['split_open'],
      causes: ['weaken.v.01'],
      entails: ['weaken.v.01'],
      registerPolarity: { register: 'technical', intensityMilli: 2500 },
      status: 'verified',
      provenance: 'test:w1',
    },
    {
      id: 'solder.v.01',
      lemma: 'solder',
      pos: 'VERB',
      gloss: 'Join metallic leads using melted filler alloy.',
      sig: 'TEC',
      hypernymId: 'join.v.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: ['solders', 'soldered', 'soldering'],
      tags: ['assembly', 'instrument:soldering_iron'],
      contextCueTags: ['alloy'],
      arity: 3,
      preconditions: ['alloy_heated'],
      effects: ['joint_sealed'],
      troponymOf: 'join.v.01',
      causes: ['bond_ready.a.01'],
      registerPolarity: { register: 'technical', intensityMilli: 640 },
      status: 'verified',
      provenance: 'test:w1',
    },
    {
      id: 'solderer.n.01',
      lemma: 'solderer',
      pos: 'NOUN',
      gloss: 'Technician or device that solders metallic leads.',
      sig: 'TEC',
      hypernymId: 'entity.n.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: ['solderers'],
      tags: ['assembly'],
      contextCueTags: ['alloy'],
      derivesFrom: { baseId: 'solder.v.01', affixRuleId: 'agent' },
      registerPolarity: { register: 'technical', intensityMilli: 400 },
      status: 'verified',
      provenance: 'test:w1',
    },
    {
      id: 'brazing_torch.n.01',
      lemma: 'brazing_torch',
      pos: 'NOUN',
      gloss: 'Compact brass heating tool for high-temperature joining.',
      sig: 'ITM',
      hypernymId: 'entity.n.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: ['brazing_torches'],
      tags: ['tool'],
      contextCueTags: ['heat'],
      primaryMaterial: 'Forged Brass',
      sizeCategory: 'Small',
      registerPolarity: { register: 'technical', intensityMilli: 500 },
      status: 'verified',
      provenance: 'test:w1',
    },
    {
      id: 'calibrated_adj.a.01',
      lemma: 'calibrated',
      pos: 'ADJ',
      gloss: 'Adjusted against a known deterministic standard.',
      sig: 'TEC',
      hypernymId: 'state_property.a.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: ['precision'],
      contextCueTags: ['standard'],
      registerPolarity: { register: 'technical', intensityMilli: 750 },
      status: 'verified',
      provenance: 'test:w1',
    },
    {
      id: 'slang_fix.a.01',
      lemma: 'snazzy',
      pos: 'ADJ',
      gloss: 'Informal stylish appearance.',
      sig: 'CPT',
      hypernymId: 'state_property.a.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: ['style'],
      contextCueTags: [],
      registerPolarity: { register: 'colloquial', intensityMilli: -1800 },
      status: 'verified',
      provenance: 'test:w1',
    },
  ];
  lex.registerSynsetOverlay(baseNodes, { overwriteExisting: false });
  return lex;
}

test('Wave W1 (Core): sparse frame v1 backward-compat, integer clamping, proposal validation, scoring, and lazy heap safety', () => {
  assert.equal(isDefaultYggdrasilLexiconInitialized(), false, 'default singleton must stay lazy on fresh import');

  const baseBefore = process.memoryUsage().heapUsed;
  const v1Lex = new YggdrasilLexicalGraph({
    version: 1,
    synsets: [
      {
        id: 'legacy_item.n.01',
        lemma: 'legacy_item',
        pos: 'NOUN',
        gloss: 'Pre-W1 v1 snapshot synset lacking all optional frame axes.',
        sig: 'ITM',
        hypernymId: 'entity.n.01',
        hyponymIds: [],
        meronymPartIds: [],
        holonymIds: [],
        synonyms: [],
        antonyms: [],
        inflections: [],
        tags: ['legacy'],
        contextCueTags: [],
        status: 'verified',
        provenance: 'test:v1',
      },
    ],
  });
  const baseDeltaMb = (process.memoryUsage().heapUsed - baseBefore) / (1024 * 1024);
  assert.ok(baseDeltaMb < 8, `expected bounded lexicon instantiation, got ${baseDeltaMb.toFixed(2)} MB`);

  const legacyNode = v1Lex.getSynset('legacy_item.n.01');
  assert.ok(legacyNode);
  assert.equal('troponymOf' in legacyNode, false, 'absent optional frame fields must stay omitted');
  assert.equal('entails' in legacyNode, false);
  assert.equal('causes' in legacyNode, false);
  assert.equal('derivesFrom' in legacyNode, false);
  assert.equal('registerPolarity' in legacyNode, false);

  // Integer milli clamping & register normalization
  assert.equal(clampRegisterIntensityMilli(2500), 1000);
  assert.equal(clampRegisterIntensityMilli(-1800), -1000);
  assert.equal(clampRegisterIntensityMilli(Number.NaN), 0);
  assert.equal(clampRegisterIntensityMilli(-0.2), 0);
  assert.equal(clampRegisterIntensityMilli(345.6), 346);
  assert.equal(normalizeLexicalRegister('TECHNICAL'), 'technical');
  assert.equal(normalizeLexicalRegister('constructor'), null);
  assert.equal(normalizeLexicalRegister('toString'), null);

  const lex = buildFrameFixtureLexicon();
  assert.equal(lex.getSynset('fracture.v.01').registerPolarity.intensityMilli, 1000);
  assert.equal(lex.getSynset('slang_fix.a.01').registerPolarity.intensityMilli, -1000);

  // Proposal validation fails closed on missing targets, self-cycles, and invalid register
  const missingTrop = lex.evaluateLexicalProposal({
    lemma: 'weld',
    pos: 'VERB',
    gloss: 'Fuse parts together with intense heat.',
    hypernymId: 'join.v.01',
    troponymOf: 'nonexistent_verb.v.01',
  });
  assert.equal(missingTrop.ok, false);
  assert.equal(missingTrop.diagnosticCode, 'LS-LEX-FRAME');
  assert.equal(missingTrop.frameWarnings?.[0]?.code, 'LS-LEX-FRAME-TARGET-MISSING');
  assert.equal(missingTrop.frameWarnings?.[0]?.axis, 'troponymOf');

  const selfCycle = lex.evaluateLexicalProposal({
    lemma: 'ripple',
    pos: 'VERB',
    gloss: 'Create gentle waves across a surface.',
    hypernymId: 'act.v.01',
    causes: ['ripple'],
  });
  assert.equal(selfCycle.ok, false);
  assert.equal(selfCycle.diagnosticCode, 'LS-LEX-FRAME');
  assert.equal(selfCycle.frameWarnings?.[0]?.code, 'LS-LEX-FRAME-CYCLE');

  const badRegister = lex.evaluateLexicalProposal({
    lemma: 'terse',
    pos: 'ADJ',
    gloss: 'Compact and sparing in expression.',
    hypernymId: 'state_property.a.01',
    registerPolarity: { register: 'galactic', intensityMilli: 500 },
  });
  assert.equal(badRegister.ok, false);
  assert.equal(badRegister.diagnosticCode, 'LS-LEX-FRAME');
  assert.equal(badRegister.frameWarnings?.[0]?.code, 'LS-LEX-FRAME-REGISTER');

  const validProp = lex.evaluateLexicalProposal({
    lemma: 'braze',
    pos: 'VERB',
    gloss: 'Join metals with high-temperature filler alloy.',
    hypernymId: 'join.v.01',
    troponymOf: 'join.v.01',
    causes: ['bond_ready.a.01'],
    entails: ['weaken.v.01'],
    derivesFrom: { baseId: 'join.v.01', affixRuleId: 'manner' },
    registerPolarity: { register: 'technical', intensityMilli: 4200 },
  });
  assert.equal(validProp.ok, true);
  assert.equal(validProp.normalizedSynset?.troponymOf, 'join.v.01');
  assert.deepEqual(validProp.normalizedSynset?.causes, ['bond_ready.a.01']);
  assert.equal(validProp.normalizedSynset?.registerPolarity?.intensityMilli, 1000);

  // Frame filtering & integer scoreMilli in scoreCandidateWordsForSlot + queryLexicalPool
  const tropScored = lex.scoreCandidateWordsForSlot({
    pos: 'VERB',
    troponymOf: 'join.v.01',
    requireFrameMatch: true,
    limit: 5,
  });
  assert.deepEqual(tropScored.map((c) => c.lemma), ['solder']);
  assert.ok(Number.isInteger(tropScored[0].scoreMilli));

  const regScored = lex.scoreCandidateWordsForSlot({
    pos: 'ADJ',
    register: 'technical',
    minIntensityMilli: 500,
    requireFrameMatch: true,
    limit: 5,
  });
  assert.deepEqual(regScored.map((c) => c.lemma), ['calibrated']);

  assert.deepEqual(lex.queryLexicalPool('frame:causes:fracture.v.01'), ['weaken']);
  assert.deepEqual(lex.queryLexicalPool('frame:troponyms:join.v.01'), ['solder']);
  assert.deepEqual(lex.queryLexicalPool('morph:agent:solder.v.01'), ['solderer']);
  assert.deepEqual(lex.queryLexicalPool('register:technical:ADJ'), ['calibrated']);
});

test('Wave W1 (Bragi): #ygg:*# slot selectors, missing-role [TBD], and sealed overlay non-interference', () => {
  const lex = buildFrameFixtureLexicon();

  const res = expandBragiGrammar(
    {
      origin:
        '#ygg:frame:causes(fracture.v.01).capitalize# | #ygg:frame:entails(fracture.v.01)# | #ygg:frame:troponymOf(solder.v.01)# | #ygg:frame:troponyms(join.v.01)# | #ygg:frame:preconditions(solder.v.01)# | #ygg:frame:effects(solder.v.01)# | #ygg:morph:agent(solder.v.01)# | #ygg:material(brazing_torch.n.01)# | #ygg:size(brazing_torch.n.01)# | #ygg:register(technical, adj)# | #ygg:frame:INSTRUMENT(solder.v.01)# | #ygg:frame:INSTRUMENT(fracture.v.01)#',
    },
    'origin',
    19,
    {},
    { lexicon: lex },
  );

  assert.equal(
    res.text,
    'Weaken | weaken | join | solder | alloy heated | joint sealed | solderer | Forged Brass | Small | calibrated | soldering iron | [TBD]',
  );

  // Overlay clearance non-interference: sealed author-only frame & tbd synset must never leak to public view
  const publicView = new LexicalOverlayView(lex, {
    observerClearance: 'public',
    containerId: 'container:public',
    boundary: openBnd('public'),
  });
  const sealedParent = new LexicalOverlayView(lex, {
    observerClearance: 'author-only',
    containerId: 'container:sealed',
    boundary: sealedBnd('author-only'),
  });
  sealedParent.registerSynsetOverlay([
    {
      id: 'secret_rivet.v.01',
      lemma: 'secret_rivet',
      pos: 'VERB',
      gloss: 'Secret joining action.',
      sig: 'LOR',
      hypernymId: 'join.v.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: [],
      contextCueTags: [],
      troponymOf: 'join.v.01',
      status: 'verified',
      provenance: 'test:sealed',
    },
    {
      id: 'sealed_gap.n.01',
      lemma: 'sealed_gap',
      pos: 'NOUN',
      gloss: 'Unresolved secret node.',
      sig: 'LOR',
      hypernymId: 'entity.n.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: [],
      contextCueTags: [],
      status: 'tbd',
      provenance: 'test:sealed',
    },
  ]);
  const publicChild = sealedParent.forkChildView({
    observerClearance: 'public',
    containerId: 'container:public_child',
    boundary: openBnd('public'),
  });

  const pubTrop = expandBragiGrammar(
    { origin: '#ygg:frame:troponyms(join.v.01)#' },
    'origin',
    7,
    {},
    { lexicon: publicChild },
  );
  assert.equal(pubTrop.text, 'solder');
  assert.equal(pubTrop.skippedTbdIds, undefined);
  assert.deepEqual(buildYggdrasilBragiGrammar({ lexicon: publicChild }).skippedTbdIds, []);
  assert.deepEqual(buildYggdrasilBragiGrammar({ lexicon: publicView }).skippedTbdIds, []);
  assert.deepEqual(buildYggdrasilBragiGrammar({ lexicon: sealedParent }).skippedTbdIds, ['sealed_gap.n.01']);
});

test('Wave W1 (Bragi): skippedTbdIds capped at 32, excludes .part stubs, sorted by compareCodeUnit, origin stays length 4', () => {
  const lex = new YggdrasilLexicalGraph();
  const tbdNodes = [];
  for (let i = 0; i < 40; i += 1) {
    const tag = i % 2 === 0 ? `Z_${String(i).padStart(2, '0')}` : `a_${String(i).padStart(2, '0')}`;
    tbdNodes.push({
      id: `${tag}.n.01`,
      lemma: tag.toLowerCase(),
      pos: 'NOUN',
      gloss: '[TBD]',
      sig: 'CPT',
      hypernymId: 'entity.n.01',
      hyponymIds: [],
      meronymPartIds: [],
      holonymIds: [],
      synonyms: [],
      antonyms: [],
      inflections: [],
      tags: [],
      contextCueTags: [],
      status: 'tbd',
      provenance: 'test:tbd',
    });
  }
  tbdNodes.push({
    ...tbdNodes[0],
    id: 'AAA_stub.n.part',
    lemma: 'aaa_stub',
  });
  lex.registerSynsetOverlay(tbdNodes);

  const expected = tbdNodes
    .filter((n) => !n.id.endsWith('.part'))
    .map((n) => n.id.toLowerCase())
    .sort(compareCodeUnit)
    .slice(0, MAX_BRAGI_SKIPPED_TBD_IDS);

  const gram = buildYggdrasilBragiGrammar({ lexicon: lex });
  assert.equal(gram.origin.length, 4);
  assert.equal(gram.skippedTbdIds.length, 32);
  assert.deepEqual(gram.skippedTbdIds, expected);
  assert.equal(gram.skippedTbdIds.some((id) => id.endsWith('.part')), false);

  const scored = synthesizeScoredSentence({ focusTerm: 'oak', seed: 42, lexicon: lex });
  assert.deepEqual(scored.skippedTbdIds, expected);

  const multi = synthesizeMultiSentenceResponse({ focalTitle: 'oak', seed: 42, lexicon: lex });
  assert.deepEqual(multi.skippedTbdIds, expected);

  const thesis = synthesizeCognitiveThesisFromCluster(
    {
      clusterId: 'w1-cluster',
      kind: 'convergent_bridge',
      focalNodes: [{ id: 'n1', title: 'oak', sig: 'FLO', epistemicRole: 'evidence' }],
      dominantSig: 'FLO',
      sharedAnchors: ['oak'],
      tensionTokens: [],
      proposedThesisTitle: 'Oak Bridge',
      proposedThesisSig: 'CPT',
      proposedThesisSummary: 'Oak anchors woodland structure.',
      proposedThesisTags: ['woodland'],
      proposedLoreScript: '@CONCEPT:oak_bridge { gloss: "placeholder" }',
      confidence: 0.9,
    },
    { seed: 42, lexicon: lex },
  );
  assert.deepEqual(thesis.skippedTbdIds, expected);
});

test('Wave W1 (GeriFreki): default vector hash invariance without includeFrameAxes, opt-in f: features active when enabled', () => {
  const frameLex = buildFrameFixtureLexicon();
  const withoutFramesLex = new YggdrasilLexicalGraph();
  const strippedNodes = ['weaken.v.01', 'join.v.01', 'bond_ready.a.01', 'fracture.v.01', 'solder.v.01', 'solderer.n.01', 'brazing_torch.n.01', 'calibrated_adj.a.01', 'slang_fix.a.01']
    .map((id) => {
      const n = frameLex.getSynset(id);
      const { troponymOf: _t, entails: _e, causes: _c, derivesFrom: _d, registerPolarity: _r, ...rest } = n;
      return rest;
    });
  withoutFramesLex.registerSynsetOverlay(strippedNodes, { overwriteExisting: false });
  const sample = 'Technicians solder copper leads under mechanical load.';

  const hashDefaultPlain = sha256Vector(buildGeriFrekiVector(sample, { lexicon: withoutFramesLex }).vector);
  const hashDefaultWithFrames = sha256Vector(buildGeriFrekiVector(sample, { lexicon: frameLex }).vector);
  assert.equal(
    hashDefaultWithFrames,
    hashDefaultPlain,
    'omitting includeFrameAxes must preserve byte-identical vector hashes when frame axes are added',
  );

  const hashExplicitFalse = sha256Vector(
    buildGeriFrekiVector(sample, { lexicon: frameLex, includeFrameAxes: false }).vector,
  );
  assert.equal(hashExplicitFalse, hashDefaultPlain);

  const hashOptIn = sha256Vector(
    buildGeriFrekiVector(sample, { lexicon: frameLex, includeFrameAxes: true, viewScopeDigest: 'scope:w1' }).vector,
  );
  assert.notEqual(
    hashOptIn,
    hashDefaultPlain,
    'includeFrameAxes: true must emit f: frame hash features',
  );

  // Retrieval check on GeriFrekiIndex threading includeFrameAxes
  const idx = new GeriFrekiIndex({ lexicon: frameLex, includeFrameAxes: true, viewScopeDigest: 'scope:w1' });
  idx.upsert('DOC-A', 'Assembly Step', 'We solder brass connectors on the board.');
  idx.upsert('DOC-B', 'Thermal Failure', 'The steel bracket will fracture under load.');
  const hits = idx.search('weaken stress', 2, { lexicon: frameLex, includeFrameAxes: true });
  assert.ok(hits.length > 0);
  assert.equal(hits[0].nuid, 'DOC-B');
});

test('Wave W1 (Parity & Ceilings): LC_ALL=C === tr_TR.UTF-8 byte parity and MCP tools/list ceilings intact', async () => {
  const parityScript = `
    import { YggdrasilLexicalGraph } from ${JSON.stringify(coreUrl)};
    import { expandBragiGrammar, buildYggdrasilBragiGrammar, buildGeriFrekiVector } from ${JSON.stringify(lingUrl)};
    const lex = new YggdrasilLexicalGraph();
    lex.registerSynsetOverlay([
      {
        id: 'weaken.v.01', lemma: 'weaken', pos: 'VERB', gloss: 'Reduce strength.', sig: 'CPT',
        hypernymId: 'act.v.01', hyponymIds: [], meronymPartIds: [], holonymIds: [],
        synonyms: [], antonyms: [], inflections: [], tags: [], contextCueTags: [],
        status: 'verified', provenance: 'parity',
      },
      {
        id: 'fracture.v.01', lemma: 'fracture', pos: 'VERB', gloss: 'Crack under stress.', sig: 'MEC',
        hypernymId: 'act.v.01', hyponymIds: [], meronymPartIds: [], holonymIds: [],
        synonyms: [], antonyms: [], inflections: [], tags: [], contextCueTags: [],
        causes: ['weaken.v.01'],
        registerPolarity: { register: 'technical', intensityMilli: 800 },
        status: 'verified', provenance: 'parity',
      },
      {
        id: 'I_TBD.n.01', lemma: 'i_tbd', pos: 'NOUN', gloss: '[TBD]', sig: 'CPT',
        hypernymId: 'entity.n.01', hyponymIds: [], meronymPartIds: [], holonymIds: [],
        synonyms: [], antonyms: [], inflections: [], tags: [], contextCueTags: [],
        status: 'tbd', provenance: 'parity',
      },
    ]);
    const scored = lex.scoreCandidateWordsForSlot({ pos: 'VERB', causes: 'weaken.v.01', requireFrameMatch: true, limit: 4 });
    const pool = lex.queryLexicalPool('frame:causes:fracture.v.01');
    const prop = lex.evaluateLexicalProposal({ lemma: 'snap', pos: 'VERB', gloss: 'Break suddenly.', hypernymId: 'act.v.01', causes: ['missing.v.01'] });
    const exp = expandBragiGrammar({ origin: '#ygg:frame:causes(fracture.v.01).capitalize#' }, 'origin', 5, {}, { lexicon: lex });
    const gram = buildYggdrasilBragiGrammar({ lexicon: lex });
    const vec = Array.from(buildGeriFrekiVector('Inspect fracture stress.', { lexicon: lex, includeFrameAxes: true }).vector);
    process.stdout.write(JSON.stringify({ scored, pool, propCode: prop.diagnosticCode, expText: exp.text, skipped: gram.skippedTbdIds, vec }));
  `;
  const runLocale = (loc) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', parityScript], {
      encoding: 'utf8',
      env: { ...process.env, LC_ALL: loc, LANG: loc },
    });
  assert.equal(runLocale('C'), runLocale('tr_TR.UTF-8'), 'Wave W1 outputs must be byte-identical across C and tr_TR.UTF-8');

  // Verify MCP tools/list ceilings remain intact
  const configs = [
    ['full', { profile: 'full', readOnly: false }, 22500],
    ['lite', { profile: 'lite', readOnly: false }, 10800],
    ['lite --read-only', { profile: 'lite', readOnly: true }, 5800],
  ];
  for (const [label, sec, ceiling] of configs) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-w1-mcp-ceilings-'));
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
