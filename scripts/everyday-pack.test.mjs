import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ALL_RECOGNIZED_SIGILS,
  CognitiveOntologyRegistry,
  CORE_COGNITIVE_PACK,
  DEFAULT_RSP_CHEMICAL_REACTIONS,
  DEFAULT_TAG_BEHAVIOR_REGISTRY,
  EVERYDAY_CATEGORY_SCHEMA,
  EVERYDAY_DOMAIN_PACK,
  EVERYDAY_LENS_PRESETS,
  EVERYDAY_YGGDRASIL_SYNSETS,
  MASTER_SIGILS,
  ROOT_ENTITY_PRIMITIVES,
  RSP_ELEMENTS,
  RSP_ELEMENT_MAP,
  YggdrasilLexicalGraph,
  applyEverydaySynsetsOverlay,
  buildVaultCardAffordanceRegistry,
  composeWeightedFacetPriors,
  createEngine,
  deriveEverydayActionBlockers,
  evaluateEpistemicChannelVisibility,
  extractCognitiveNode,
  getDefaultCognitiveOntologyRegistry,
  inferRootPrimitiveFromSig,
  isSeedSynset,
  normalizeSensorySignatures,
  planGoal,
  pruneActionsByBlockers,
  pruneBlockedTagActions,
  resolveDomainPack,
  resolveEverydayLens,
  resolveSensorySignatureAlias,
  syncOntologyToRspCatalog,
  validateCredentialSafeAccountFields,
} from '../packages/core/dist/index.js';

test('3E.1 Multi-label weighted facets, composable priors, and Lid projection', () => {
  assert.equal(ROOT_ENTITY_PRIMITIVES.length, 10);
  assert.equal(inferRootPrimitiveFromSig('ACC'), 'account');
  assert.equal(inferRootPrimitiveFromSig('PER'), 'agent');
  assert.equal(inferRootPrimitiveFromSig('LOC'), 'place');
  assert.equal(inferRootPrimitiveFromSig('PRJ'), 'process');
  assert.equal(inferRootPrimitiveFromSig('REF'), 'document');

  const facets = [
    {
      facet: 'primary_account',
      rootPrimitive: 'account',
      confidenceMilli: 850,
      provenance: 'user-authored',
      priorsMilli: { recurring: 800, risk: 200 },
    },
    {
      facet: 'shared_household',
      rootPrimitive: 'organization',
      confidenceMilli: 500,
      provenance: 'inferred',
      priorsMilli: { recurring: 400, shared: 1000 },
    },
  ];
  const composed = composeWeightedFacetPriors(facets);
  assert.equal(composed.dominantPrimitive, 'account');
  assert.equal(composed.rootWeightsMilli.account, 850);
  assert.equal(composed.rootWeightsMilli.organization, 500);
  assert.equal(composed.priorsMilli.recurring, 880); // floor(800*850/1000) + floor(400*500/1000) = 680 + 200
  assert.equal(composed.priorsMilli.shared, 500);

  const cardWithFacets = {
    id: 'card-acc-1',
    nuid: 'ODIN-ACC-BANK-FE-SYD',
    title: 'Checking Account',
    type: 'Account',
    sig: 'ACC',
    tags: ['everyday', 'finance'],
    content: '',
    fields: { credential_ref: 'vault://1password/checking' },
    facets: [
      ...facets,
      { facet: 'clamped', rootPrimitive: 'concept', confidenceMilli: 1500, provenance: 'test' },
    ],
    version: 1,
  };
  const lid = extractCognitiveNode(cardWithFacets);
  assert.equal(lid.facets?.weightedFacets?.length, 3);
  assert.equal(lid.facets?.weightedFacets?.[2].confidenceMilli, 1000);

  const cardDefaultFacet = {
    id: 'card-loc-1',
    nuid: 'ODIN-LOC-KITCH-FE-SYD',
    title: 'Kitchen',
    type: 'Location',
    sig: 'LOC',
    tags: [],
    content: '',
    fields: {},
    version: 1,
  };
  const defaultLid = extractCognitiveNode(cardDefaultFacet);
  assert.deepEqual(defaultLid.facets?.weightedFacets, [
    { facet: 'loc', rootPrimitive: 'place', confidenceMilli: 1000, provenance: 'sig-derived' },
  ]);
});

test('3E.1 Pre-search blocker pruning in TagActionBehaviorRegistry and planGoal', () => {
  const twoHanded = DEFAULT_TAG_BEHAVIOR_REGISTRY.collectActionsForTags(['#two_handed']);
  assert.ok(twoHanded.some((a) => a.actionId === '@ACT:operate_two_handed'));

  const prunedOneArm = DEFAULT_TAG_BEHAVIOR_REGISTRY.collectActionsForTags(['#two_handed'], {
    blockers: ['one_arm'],
  });
  assert.equal(prunedOneArm.some((a) => a.actionId === '@ACT:operate_two_handed'), false);

  const tickBlocked = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(
    ['#two_handed'],
    {},
    { blockers: ['one_arm'] },
  );
  assert.equal(tickBlocked.status, 'failure');
  assert.ok(tickBlocked.trace.some((t) => t.includes('pruned:@ACT:operate_two_handed')));

  const driveBlocked = pruneBlockedTagActions(
    DEFAULT_TAG_BEHAVIOR_REGISTRY.collectActionsForTags(['#driving_errand']),
    ['#car_in_shop'],
  );
  assert.equal(driveBlocked.allowed.length, 0);
  assert.equal(driveBlocked.pruned.length, 1);

  const actions = [
    {
      id: 'operate_two_handed',
      cost: 1,
      preconditions: [],
      effects: [{ fact: 'task_done', operation: 'set', value: true }],
      blockedBy: ['one_arm'],
    },
    {
      id: 'drive_errand',
      cost: 1,
      preconditions: [],
      effects: [{ fact: 'errand_done', operation: 'set', value: true }],
      blockedBy: ['car_in_shop'],
    },
    {
      id: 'walk_or_delegate',
      cost: 3,
      preconditions: [],
      effects: [{ fact: 'errand_done', operation: 'set', value: true }],
    },
  ];
  const pruneCheck = pruneActionsByBlockers(actions, { one_arm: true }, ['car_in_shop']);
  assert.deepEqual(pruneCheck.prunedIds.sort(), ['drive_errand', 'operate_two_handed']);
  assert.deepEqual(pruneCheck.allowed.map((a) => a.id), ['walk_or_delegate']);

  const planRes = planGoal({
    entityId: 'agent-1',
    cycle: { contractVersion: 1, id: 'c1', index: 1, seed: 42, elapsedMs: 0 },
    facts: { one_arm: true, car_in_shop: true },
    goal: { id: 'g1', desiredFacts: [{ fact: 'errand_done', operator: 'equals', value: true }] },
    actions,
  });
  assert.equal(planRes.ok, true);
  if (planRes.ok) {
    assert.deepEqual(planRes.plan.steps.map((s) => s.actionId), ['walk_or_delegate']);
  }

  const impossibleRes = planGoal({
    entityId: 'agent-1',
    cycle: { contractVersion: 1, id: 'c2', index: 2, seed: 42, elapsedMs: 0 },
    facts: { one_arm: true },
    goal: { id: 'g2', desiredFacts: [{ fact: 'task_done', operator: 'equals', value: true }] },
    actions: [actions[0]],
  });
  assert.equal(impossibleRes.ok, false);
  if (!impossibleRes.ok) {
    assert.equal(impossibleRes.failure.reason, 'no_plan');
    assert.equal(impossibleRes.failure.exploredStates, 1);
  }
});

test('3E.1 Single ontology source of truth and zero dangling RSP elementCatalog references', () => {
  const defaultReg = getDefaultCognitiveOntologyRegistry();
  assert.equal(defaultReg.getCategorySchema('everyday')?.domainPack, 'everyday');
  const syncResult = syncOntologyToRspCatalog(defaultReg);
  assert.ok(syncResult.syncedPrimitives >= CORE_COGNITIVE_PACK.primitives.length);

  const checkMissing = (tags) => {
    const missing = new Set();
    for (const tag of tags ?? []) {
      if (!RSP_ELEMENT_MAP.has(tag.toLowerCase())) missing.add(tag.toLowerCase());
    }
    return [...missing];
  };

  for (const el of RSP_ELEMENTS) {
    assert.deepEqual(checkMissing(el.catalysts), [], `Dangling catalysts on ${el.tag}`);
    assert.deepEqual(checkMissing(el.inhibitors), [], `Dangling inhibitors on ${el.tag}`);
    assert.deepEqual(checkMissing(el.counterparts), [], `Dangling counterparts on ${el.tag}`);
  }
  for (const rule of DEFAULT_RSP_CHEMICAL_REACTIONS) {
    const rp = [...rule.reactants, ...rule.products].map((x) => x.tag);
    const ci = [...(rule.catalysts ?? []), ...(rule.inhibitors ?? [])];
    assert.deepEqual(checkMissing(rp), [], `Dangling reactant/product on ${rule.id}`);
    assert.deepEqual(checkMissing(ci), [], `Dangling catalyst/inhibitor on ${rule.id}`);
  }

  const combined = new CognitiveOntologyRegistry({
    includeCorePack: true,
    extraPacks: [EVERYDAY_DOMAIN_PACK],
  });
  assert.equal(combined.auditOntology().brokenReferenceCount, 0);
});

test('3E.2 Keeper 1: Prototype-safe sensory signature aliasing', () => {
  assert.equal(resolveSensorySignatureAlias('visual'), 'sight');
  assert.equal(resolveSensorySignatureAlias('#sns-acoustic'), 'sound');
  assert.equal(resolveSensorySignatureAlias('sense:olfactory'), 'smell');
  assert.equal(resolveSensorySignatureAlias('gustatory'), 'taste');
  assert.equal(resolveSensorySignatureAlias('haptic'), 'touch');
  assert.equal(resolveSensorySignatureAlias('thermal'), 'touch');
  assert.equal(resolveSensorySignatureAlias('constructor'), null);
  assert.equal(resolveSensorySignatureAlias('toString'), null);
  assert.deepEqual(
    normalizeSensorySignatures(['optical', 'visual', 'audio', 'scent', 'flavor', 'seismic']),
    ['sight', 'sound', 'smell', 'taste', 'touch'],
  );
});

test('3E.2 Keeper 2: Everyday EpistemicLens presets are non-omniscient and Heimdall-gated', () => {
  assert.equal(EVERYDAY_LENS_PRESETS.length, 4);
  const ids = EVERYDAY_LENS_PRESETS.map((l) => l.id).sort();
  assert.deepEqual(ids, ['lens-guest', 'lens-household', 'lens-owner', 'lens-work']);

  const owner = resolveEverydayLens('lens-owner');
  assert.ok(owner);
  assert.notEqual(owner.type, 'omniscient');
  assert.equal(owner.channelAcuity['true-sight'], 0);
  // Cloned copy must not mutate preset
  owner.channelAcuity.optical = 0;
  assert.equal(resolveEverydayLens('lens-owner')?.channelAcuity.optical, 4);

  for (const preset of EVERYDAY_LENS_PRESETS) {
    assert.notEqual(preset.type, 'omniscient', `${preset.id} must not be omniscient`);
    assert.equal(preset.channelAcuity['true-sight'], 0, `${preset.id} must not have true-sight`);
    const sealedVis = evaluateEpistemicChannelVisibility(preset, 'sealed');
    assert.equal(sealedVis.visible, false, `${preset.id} must not bypass sealed Heimdall checks`);
    assert.equal(sealedVis.acuityMilli, 0, `${preset.id} sealed acuity must be 0`);
  }
});

test('3E.2 Keeper 3: ACC sigil preserves 80 MASTER_SIGILS and rejects raw secrets', () => {
  assert.equal(Object.keys(MASTER_SIGILS).length, 80);
  assert.ok(ALL_RECOGNIZED_SIGILS.ACC);
  assert.equal(ALL_RECOGNIZED_SIGILS.ACC.sigil, 'ACC');

  const safe = validateCredentialSafeAccountFields({
    service: 'Example Bank',
    credential_ref: 'vault://1password/checking',
    username: 'household-primary',
  });
  assert.equal(safe.ok, true);
  assert.equal(safe.credentialRef, 'vault://1password/checking');
  assert.deepEqual(safe.violations, []);

  for (const bad of [
    { password: 'hunter2password!' },
    { api_key: 'not-a-pointer' },
    { note: 'token sk-1234567890abcdef1234' },
    { note: 'ghp_1234567890abcdefghijklmnop' },
    { note: '-----BEGIN RSA PRIVATE KEY-----\nMIIE...' },
  ]) {
    const res = validateCredentialSafeAccountFields(bad);
    assert.equal(res.ok, false, `Expected raw secret rejection for ${JSON.stringify(bad)}`);
    assert.ok(res.violations.length > 0);
  }
});

test('3E.2 Keeper 4: ~90 everyday Yggdrasil synsets overlay is non-destructive and domain pack aliases resolve cleanly', () => {
  assert.ok(
    EVERYDAY_YGGDRASIL_SYNSETS.length >= 88,
    `Expected >= 88 everyday synsets, got ${EVERYDAY_YGGDRASIL_SYNSETS.length}`,
  );
  assert.deepEqual(EVERYDAY_CATEGORY_SCHEMA.suppressedAutoSigs, []);

  const lexicon = new YggdrasilLexicalGraph();
  const seedsBefore = lexicon
    .listSynsets()
    .filter((s) => isSeedSynset(s))
    .map((s) => ({ id: s.id, gloss: s.gloss, sig: s.sig, status: s.status }));

  const firstApply = applyEverydaySynsetsOverlay(lexicon);
  assert.equal(firstApply.added, EVERYDAY_YGGDRASIL_SYNSETS.length);
  assert.equal(firstApply.skipped, 0);

  // Idempotent second apply skips all existing
  const secondApply = applyEverydaySynsetsOverlay(lexicon);
  assert.equal(secondApply.added, 0);
  assert.equal(secondApply.skipped, EVERYDAY_YGGDRASIL_SYNSETS.length);

  // Every locked seed synset stays completely untouched
  for (const seed of seedsBefore) {
    const after = lexicon.getSynset(seed.id);
    assert.ok(after);
    assert.equal(after.gloss, seed.gloss);
    assert.equal(after.sig, seed.sig);
    assert.equal(after.status, seed.status);
  }

  // Attempting to overwrite a seed synset via overlay is skipped
  const seedAttempt = lexicon.registerSynsetOverlay(
    [
      {
        ...EVERYDAY_YGGDRASIL_SYNSETS[0],
        id: 'entity.n.01',
        gloss: 'CORRUPTED',
      },
    ],
    { overwriteExisting: true },
  );
  assert.equal(seedAttempt.added, 0);
  assert.equal(seedAttempt.skipped, 1);
  assert.notEqual(lexicon.getSynset('entity.n.01')?.gloss, 'CORRUPTED');

  // resolveDomainPack aliases work without regressing existing packs
  for (const alias of ['everyday', 'personal', 'life', 'household', 'daily', 'home', 'pack:everyday']) {
    assert.equal(resolveDomainPack({ domainPack: alias }), 'everyday');
  }
  assert.equal(resolveDomainPack({ templateId: 'everyday-life' }), 'everyday');
  assert.equal(resolveDomainPack({ templateId: 'personal-assistant' }), 'everyday');
  assert.equal(resolveDomainPack({ domainPack: 'general' }), 'general');
  assert.equal(resolveDomainPack({ domainPack: 'science' }), 'science');
  assert.equal(resolveDomainPack({ domainPack: 'world' }), 'world');
  assert.equal(resolveDomainPack({ domainPack: 'blank' }), 'blank');
  assert.equal(resolveDomainPack({}), 'general');
});

test('Phase 0/2: deriveEverydayActionBlockers round-trips through cardAffordances and evaluateTagsBehavior', () => {
  const blockers = deriveEverydayActionBlockers({
    id: 'act_drive_long',
    cost: 2,
    preconditions: [],
    effects: [],
    requiresVehicle: true,
    durationMinutes: 60,
  });
  assert.ok(blockers.includes('car_in_shop'));
  assert.ok(blockers.includes('only_30_min'));

  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'CARD-EV-1',
      title: 'Long Drive',
      sig: 'TSK',
      type: 'TSK',
      tags: ['#driving_errand', '#deep_work'],
      content: 'Off-site deep work errand.',
    },
  });
  const world = engine.store.getWorld('default');
  const bundle = buildVaultCardAffordanceRegistry(world, {
    observer: 'player:alice',
    role: 'player',
    activeBlockers: blockers,
  });
  assert.equal(bundle.affordances.filter((a) => a.kind === 'tag_dynamic_action').length, 0);
  assert.ok(bundle.whyBlocked.some((r) => r.actionId === '@ACT:drive_errand'));
  assert.ok(bundle.whyBlocked.some((r) => r.actionId === '@ACT:run_deep_work_block'));

  const tick = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(['#driving_errand', '#deep_work'], {}, { blockers });
  assert.equal(tick.status, 'failure');
  assert.equal(tick.unlockedActions.length, 0);
  assert.equal((tick.prunedActions ?? []).length, 2);
});
