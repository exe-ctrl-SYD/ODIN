import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALL_TAG_PACK_IDS,
  DEFAULT_TAG_BEHAVIOR_REGISTRY,
  VOID_RND_PARKING_LOT_TAGS,
  WAVE1_DEFAULT_PACK_IDS,
  assertNoTagIdCollisions,
  buildVaultCardAffordanceRegistry,
  collectBundlesForPacks,
  computeActivePackDigest,
  createDefaultTagBehaviorRegistry,
  createEngine,
  createTagBehaviorRegistryForPacks,
  detectTagActionIdCollisions,
  detectTagIdCollisions,
  evaluateBehaviorTree,
  evaluateUnifiedSmartActions,
  resolveActionSafetyMeta,
} from '../packages/core/dist/index.js';

async function httpJson(baseUrl, method, route, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(route, baseUrl);
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request(
      u,
      {
        method,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
          : undefined,
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({ status: res.statusCode, json: text ? JSON.parse(text) : {} });
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('Tag Behavior Registry covers 18+ domain-general & tactical tags and evaluates Behavior Trees deterministically', () => {
  const tags = DEFAULT_TAG_BEHAVIOR_REGISTRY.listTags();
  assert.ok(tags.length >= 18, `Expected at least 18 registered tag bundles, got ${tags.length}`);

  for (const expectedTag of [
    '#archer',
    '#guard',
    '#medic',
    '#scout',
    '#researcher',
    '#investigator',
    '#engineer',
    '#architect',
    '#curator',
    '#diplomat',
    '#merchant',
    '#craftsman',
    '#navigator',
    '#alchemist',
    '#historian',
    '#powered',
    '#flammable',
    '#sealed',
  ]) {
    assert.ok(tags.includes(expectedTag), `Missing expected tag bundle ${expectedTag}`);
  }

  // #archer Behavior Tree branches dynamically from context
  const reloadTick = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(['#archer'], { ammo: 0, distance: 30 });
  assert.equal(reloadTick.status, 'success');
  assert.equal(reloadTick.selectedTag, '#archer');
  assert.equal(reloadTick.selectedActionId, '@ACT:check_quiver');
  assert.ok(reloadTick.unlockedActions.length >= 6);

  const boolReloadTick = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(['#archer'], { has_ammo: false, distance: 30 });
  assert.equal(boolReloadTick.selectedActionId, '@ACT:check_quiver');
  const quiverSpec = DEFAULT_TAG_BEHAVIOR_REGISTRY.get('#archer')?.actions.find((a) => a.actionId === '@ACT:check_quiver');
  assert.equal(quiverSpec?.effects?.has_ammo, true);
  assert.ok(Number(quiverSpec?.effects?.ammo ?? 0) > 0);

  const kiteTick = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(['archer'], { ammo: 5, distance: 5 });
  assert.equal(kiteTick.selectedActionId, '@ACT:kite_and_reposition');

  const vantageTick = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(['#archer'], {
    ammo: 5,
    distance: 20,
    high_ground_available: true,
    has_high_ground: false,
  });
  assert.equal(vantageTick.selectedActionId, '@ACT:take_high_ground');

  const volleyTick = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(['#archer'], {
    ammo: 5,
    distance: 20,
    high_ground_available: false,
    has_los: true,
  });
  assert.equal(volleyTick.selectedActionId, '@ACT:loose_volley');

  const suppressTick = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(['#archer'], {
    ammo: 5,
    distance: 20,
    high_ground_available: false,
    has_los: false,
  });
  assert.equal(suppressTick.selectedActionId, '@ACT:suppressing_fire');

  // Domain-general bundles (#researcher, #engineer, #medic)
  const researcherCite = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(['#researcher'], { uncited_claims: 3 });
  assert.equal(researcherCite.selectedActionId, '@ACT:verify_citation');

  const researcherCross = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(['#researcher'], {
    uncited_claims: 0,
    source_count: 3,
  });
  assert.equal(researcherCross.selectedActionId, '@ACT:cross_reference');

  const engineerFault = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(['#engineer'], { fault_active: true });
  assert.equal(engineerFault.selectedActionId, '@ACT:diagnose_fault');

  const medicCrit = DEFAULT_TAG_BEHAVIOR_REGISTRY.evaluateTagsBehavior(['#medic'], { patient_health: 15 });
  assert.equal(medicCrit.selectedActionId, '@ACT:stabilize_critical');

  // Custom dynamic tag registration
  const customRegistry = createDefaultTagBehaviorRegistry();
  customRegistry.register({
    tag: 'drone_pilot',
    domain: 'operations',
    summary: 'Custom robotics operator tag.',
    actions: [
      {
        actionId: '@ACT:launch_drone',
        label: 'Launch Recon Drone',
        category: 'ops',
        cost: 1,
        preconditions: { battery_ok: true },
        effects: { airborne: true },
        description: 'Deploy aerial telemetry drone.',
      },
      {
        actionId: '@ACT:recharge_drone',
        label: 'Recharge Drone Cell',
        category: 'maintenance',
        cost: 1,
        preconditions: {},
        effects: { battery_ok: true },
        description: 'Dock drone for charging.',
      },
    ],
    tree: {
      kind: 'selector',
      id: 'drone_root',
      children: [
        {
          kind: 'sequence',
          id: 'drone_charge',
          children: [
            { kind: 'condition', id: 'low_bat', key: 'battery_pct', op: '<', value: 20 },
            { kind: 'action', id: 'act_charge', actionId: '@ACT:recharge_drone', label: 'Recharge Drone Cell' },
          ],
        },
        { kind: 'action', id: 'act_launch', actionId: '@ACT:launch_drone', label: 'Launch Recon Drone' },
      ],
    },
  });
  assert.equal(
    customRegistry.evaluateTagsBehavior(['#drone_pilot'], { battery_pct: 10 }).selectedActionId,
    '@ACT:recharge_drone',
  );
  assert.equal(
    evaluateBehaviorTree(customRegistry.get('#drone_pilot').tree, { battery_pct: 80 }).selectedActionId,
    '@ACT:launch_drone',
  );
});

test('buildVaultCardAffordanceRegistry emits tag_dynamic_action & link_relation_affordance while enforcing Huginn secrecy', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-PER-ELARA-FE-SYD',
      title: 'Elara Windstrider',
      sig: 'PER',
      type: 'PER',
      tags: ['#archer'],
      content: 'Ranger watching the pass.',
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-LOC-PASS-FE-SYD',
      title: 'North Pass Watch',
      sig: 'LOC',
      type: 'LOC',
      tags: ['#scout'],
      content: 'High ridge outpost overlooking the canyon.',
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-OBJ-BREASTPLATE-FE-SYD',
      title: 'Mithril Breastplate',
      sig: 'OBJ',
      type: 'OBJ',
      tags: ['#sealed'],
      content: 'Finely fitted chest armor.',
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-CPT-MITHRIL-FE-SYD',
      title: 'Mithril Alloy',
      sig: 'CPT',
      type: 'CPT',
      content: 'Silver-light metal forged by smiths.',
    },
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'ODIN-OBJ-REACTOR-FE-SYD',
      title: 'Beacon Relay',
      sig: 'OBJ',
      type: 'OBJ',
      content: 'Signal relay atop the ridge.',
      boundary: { state: 'sealed', clearance: 'author-only' },
    },
  });

  engine.commands.link.create({
    actor: 'creator:odin',
    link: {
      id: 'lnk-bp-material',
      sourceNuid: 'ODIN-OBJ-BREASTPLATE-FE-SYD',
      targetNuid: 'ODIN-CPT-MITHRIL-FE-SYD',
      relationshipType: 'made_of',
      direction: 'forward',
      axis: 'compositional',
      weightMilli: 900,
    },
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: {
      id: 'lnk-bp-wearer',
      sourceNuid: 'ODIN-OBJ-BREASTPLATE-FE-SYD',
      targetNuid: 'ODIN-PER-ELARA-FE-SYD',
      relationshipType: 'worn_on',
      direction: 'forward',
      axis: 'spatial',
      weightMilli: 900,
    },
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: {
      id: 'lnk-elara-secret',
      sourceNuid: 'ODIN-PER-ELARA-FE-SYD',
      targetNuid: 'ODIN-OBJ-REACTOR-FE-SYD',
      relationshipType: 'powered_by',
      direction: 'forward',
      axis: 'causal',
      weightMilli: 800,
    },
  });

  const world = engine.store.getWorld('default');

  // Creator sees both tag_dynamic_action and link_relation_affordance (including sealed target)
  const creatorBundle = buildVaultCardAffordanceRegistry(world, {
    observer: 'creator:odin',
    role: 'creator',
    maxAffordances: 128,
    maxPerCard: 12,
  });
  const tagAffs = creatorBundle.affordances.filter((a) => a.kind === 'tag_dynamic_action');
  const linkAffs = creatorBundle.affordances.filter((a) => a.kind === 'link_relation_affordance');

  assert.ok(tagAffs.some((a) => a.actionId === '@ACT:loose_volley'), 'Expected #archer loose_volley affordance');
  assert.ok(tagAffs.some((a) => a.actionId === '@ACT:mark_hazard'), 'Expected #scout mark_hazard affordance');
  assert.ok(
    linkAffs.some((a) => a.relationshipType === 'made_of' && a.linkedNuid === 'ODIN-CPT-MITHRIL-FE-SYD'),
    'Expected made_of link affordance',
  );
  assert.ok(
    linkAffs.some((a) => a.relationshipType === 'worn_on' && a.linkedNuid === 'ODIN-PER-ELARA-FE-SYD'),
    'Expected worn_on link affordance',
  );
  assert.ok(
    linkAffs.some((a) => a.relationshipType === 'powered_by' && a.linkedNuid === 'ODIN-OBJ-REACTOR-FE-SYD'),
    'Creator should see powered_by link affordance to sealed target',
  );

  // Player observer must NOT see secret/sealed Beacon Relay via link_relation_affordance
  const playerBundle = buildVaultCardAffordanceRegistry(world, {
    observer: 'player:alice',
    role: 'player',
    maxAffordances: 128,
    maxPerCard: 12,
  });
  const playerLinkAffs = playerBundle.affordances.filter((a) => a.kind === 'link_relation_affordance');
  assert.ok(
    !playerLinkAffs.some((a) => a.linkedNuid === 'ODIN-OBJ-REACTOR-FE-SYD'),
    'Sealed target leaked into player link_relation_affordance',
  );
  assert.ok(
    playerLinkAffs.some((a) => a.relationshipType === 'made_of' && a.linkedNuid === 'ODIN-CPT-MITHRIL-FE-SYD'),
    'Public made_of link should remain visible to player',
  );
});

test('Observatory HTTP endpoints: /api/tags/behaviors, /api/ops/execute, /api/ymir persistence, /api/chat evidencePacket, and UI parity', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-tag-wiring-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDir;

  const { server, resetIngestSession } = await import('../apps/observatory/server.mjs');
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    resetIngestSession();

    // 1. GET /api/tags/behaviors (full & filtered)
    const allTagsRes = await httpJson(baseUrl, 'GET', '/api/tags/behaviors');
    assert.equal(allTagsRes.status, 200);
    assert.equal(allTagsRes.json.ok, true);
    assert.ok(allTagsRes.json.tags.length >= 18);

    const filteredRes = await httpJson(baseUrl, 'GET', '/api/tags/behaviors?tags=archer,researcher');
    assert.equal(filteredRes.status, 200);
    assert.equal(filteredRes.json.bundles.length, 2);
    assert.ok(filteredRes.json.actions.some((a) => a.actionId === '@ACT:loose_volley'));
    assert.ok(filteredRes.json.actions.some((a) => a.actionId === '@ACT:verify_citation'));

    // 2. POST /api/tags/behaviors/tick
    const tickEmptyQuiver = await httpJson(baseUrl, 'POST', '/api/tags/behaviors/tick', {
      tags: ['#archer'],
      context: { ammo: 0 },
    });
    assert.equal(tickEmptyQuiver.status, 200);
    assert.equal(tickEmptyQuiver.json.result.selectedActionId, '@ACT:check_quiver');

    const tickVolley = await httpJson(baseUrl, 'POST', '/api/tags/behaviors/tick', {
      tags: ['#archer'],
      context: { ammo: 5, distance: 20, has_los: true },
    });
    assert.equal(tickVolley.status, 200);
    assert.equal(tickVolley.json.result.selectedActionId, '@ACT:loose_volley');

    // 3. Ingest note + POST /api/ops/execute
    const ingestRes = await httpJson(baseUrl, 'POST', '/api/ingest', {
      sourceDoc: 'Iron Breastplate Ledger',
      rawText: 'The Iron Breastplate is crafted from Steel Ingot and worn on Elara Windstrider. Elara Windstrider uses Longbow.',
    });
    assert.equal(ingestRes.status, 200);

    const rollRes = await httpJson(baseUrl, 'POST', '/api/ops/execute', {
      op: 'roll',
      expr: '2d6',
      includeGrammar: true,
    });
    assert.equal(rollRes.status, 200);
    assert.equal(rollRes.json.ok, true);
    assert.equal(typeof rollRes.json.gbnfGrammar, 'string');
    assert.ok(rollRes.json.gbnfGrammar.includes('root ::='));

    const relOpRes = await httpJson(baseUrl, 'POST', '/api/ops/execute', {
      op: 'relations',
      entity: 'Iron Breastplate',
    });
    assert.equal(relOpRes.status, 200);
    assert.equal(relOpRes.json.ok, true);

    // 4. Ymir propose -> approve -> GET /api/ymir/state -> reload persistence from odin-learning-state.json
    const propRes = await httpJson(baseUrl, 'POST', '/api/ymir/propose', {
      resetBudget: true,
      wantId: 'want_calibration',
      traceRef: 'miss:rumor@800:5/10',
      attentionShareMilli: 300,
      draftLoreScript: '---\nlorescript: "5.0"\n---\n$RumorTbdSink = [200]\n$ConfidenceCap = [780]\n',
    });
    assert.equal(propRes.status, 200);
    assert.equal(propRes.json.ok, true);
    const version = propRes.json.overlayEntry.version;

    const appRes = await httpJson(baseUrl, 'POST', '/api/ymir/approve', { version });
    assert.equal(appRes.status, 200);
    assert.equal(appRes.json.ok, true);

    const ymirStateRes = await httpJson(baseUrl, 'GET', '/api/ymir/state');
    assert.equal(ymirStateRes.status, 200);
    assert.ok(ymirStateRes.json.calibration);
    assert.ok(Array.isArray(ymirStateRes.json.appliedDirectives));
    assert.ok(ymirStateRes.json.appliedDirectives.length >= 1);
    assert.equal(ymirStateRes.json.effectiveDirectives.confidenceCapMilli, 780);

    const learningStatePath = path.join(tmpDir, 'odin-learning-state.json');
    assert.ok(fs.existsSync(learningStatePath), 'Expected odin-learning-state.json sidecar on disk');

    // Reset memory session & reload default workspace to verify persistence hydration
    resetIngestSession();
    const reloadRes = await httpJson(baseUrl, 'POST', '/api/workspaces/load', { workspaceId: 'default' });
    assert.equal(reloadRes.status, 200);

    const ymirReloadedRes = await httpJson(baseUrl, 'GET', '/api/ymir/state');
    assert.equal(ymirReloadedRes.status, 200);
    assert.ok(
      ymirReloadedRes.json.appliedDirectives.some((d) => d.confidenceCapMilli === 780),
      'Approved Ymir directives should persist and rehydrate from odin-learning-state.json',
    );
    assert.equal(ymirReloadedRes.json.effectiveDirectives.confidenceCapMilli, 780);

    // 5. POST /api/chat returns EvidencePacket + AnswerVerification offline
    const chatRes = await httpJson(baseUrl, 'POST', '/api/chat', {
      message: 'What is Iron Breastplate crafted from?',
      useLoopback: false,
    });
    assert.equal(chatRes.status, 200);
    assert.ok(chatRes.json.evidencePacket, 'Expected evidencePacket on /api/chat response');
    assert.ok(chatRes.json.answerVerification, 'Expected answerVerification on /api/chat response');
    assert.equal(chatRes.json.answerVerification.ok, true);

    // 6. Static Observatory UI parity checks in apps/observatory/app.js
    const appJsPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../apps/observatory/app.js');
    const appJs = fs.readFileSync(appJsPath, 'utf8');
    assert.ok(!/\bt\.mood\b/.test(appJs), 'Stale t.mood reference found in app.js');
    assert.ok(!/\bt\.kind\b/.test(appJs), 'Stale t.kind reference found in app.js');
    assert.ok(!/\bl\.lesson\b/.test(appJs), 'Stale l.lesson reference found in app.js');
    assert.ok(appJs.includes('5.0'), 'Expected LoreScript 5.0 placeholder in app.js');
    for (const route of [
      '/api/core/beliefs',
      '/api/ingest/progress',
      '/api/reconcile/verify-reparent',
      '/api/sleep-cycle/compounding',
      '/api/tags/behaviors',
      '/api/vault/source-boxes',
      '/api/concepts/staged',
      '/api/concepts/scan',
    ]) {
      assert.ok(appJs.includes(route), `Missing Observatory UI caller for ${route}`);
    }

    // 7. Observatory GET/POST tag behaviors forward live blockers and pack toggles
    const getBlocked = await httpJson(
      baseUrl,
      'GET',
      '/api/tags/behaviors?tags=%23driving_errand&blockers=car_in_shop',
    );
    assert.equal(getBlocked.status, 200);
    assert.equal(getBlocked.json.actions.length, 0);
    assert.ok(getBlocked.json.whyBlocked.some((r) => r.actionId === '@ACT:drive_errand'));
    assert.match(getBlocked.json.activePackDigest, /^[0-9a-f]{8}$/);

    const postBlocked = await httpJson(baseUrl, 'POST', '/api/tags/behaviors/tick', {
      tags: ['#driving_errand'],
      blockers: ['car_in_shop'],
    });
    assert.equal(postBlocked.status, 200);
    assert.equal(postBlocked.json.result.status, 'failure');
    assert.ok(postBlocked.json.whyBlocked.some((r) => r.actionId === '@ACT:drive_errand'));
    assert.equal(postBlocked.json.activePackDigest, getBlocked.json.activePackDigest);

    // 8. Cleanup 4: Observatory /api/tags/behaviors (+ /tick) hide sealed-privacy tag definitions from non-creators
    const allDefault = await httpJson(baseUrl, 'GET', '/api/tags/behaviors');
    assert.equal(allDefault.status, 200);
    assert.ok(!allDefault.json.tags.includes('#redacted_vault'), 'Omitted role must hide #redacted_vault');
    assert.ok(!allDefault.json.tags.includes('#leakage_risk'), 'Omitted role must hide #leakage_risk');

    const sealedAsPlayer = await httpJson(
      baseUrl,
      'GET',
      '/api/tags/behaviors?tags=%23redacted_vault,%23leakage_risk,%23archer&role=player',
    );
    assert.equal(sealedAsPlayer.status, 200);
    assert.deepEqual(sealedAsPlayer.json.tags, ['#archer']);
    assert.equal(sealedAsPlayer.json.bundles.length, 1);
    assert.ok(!sealedAsPlayer.json.actions.some((a) => a.safety?.privacyBoundary === 'sealed'));

    const sealedAsCreator = await httpJson(
      baseUrl,
      'GET',
      '/api/tags/behaviors?tags=%23redacted_vault,%23leakage_risk&role=creator',
    );
    assert.equal(sealedAsCreator.status, 200);
    assert.equal(sealedAsCreator.json.bundles.length, 2);
    assert.ok(sealedAsCreator.json.actions.some((a) => a.actionId === '@ACT:audit_access_log'));
    assert.ok(sealedAsCreator.json.actions.some((a) => a.actionId === '@ACT:audit_leakage_access_log'));

    const tickSealedPlayer = await httpJson(baseUrl, 'POST', '/api/tags/behaviors/tick', {
      tags: ['#redacted_vault'],
      role: 'player',
    });
    assert.equal(tickSealedPlayer.status, 200);
    assert.equal(tickSealedPlayer.json.result.status, 'failure');
    assert.equal(tickSealedPlayer.json.result.selectedActionId, null);
    assert.equal(tickSealedPlayer.json.result.unlockedActions.length, 0);
    assert.equal(tickSealedPlayer.json.result.matchedTags.length, 0);

    const tickSealedCreator = await httpJson(baseUrl, 'POST', '/api/tags/behaviors/tick', {
      tags: ['#redacted_vault'],
      role: 'creator',
    });
    assert.equal(tickSealedCreator.status, 200);
    assert.equal(tickSealedCreator.json.result.status, 'success');
    assert.ok(tickSealedCreator.json.result.unlockedActions.length >= 3);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 2 Pack Loader: 138 zero-overlap tags, Wave 1 default (68), Wave 2 opt-in, 21 parking-lot & fail-closed safety', () => {
  const wave1 = collectBundlesForPacks(WAVE1_DEFAULT_PACK_IDS);
  assert.equal(wave1.bundles.length, 68, 'Wave 1 default must contain 22 + 36 + 10 = 68 tags');
  assert.equal(DEFAULT_TAG_BEHAVIOR_REGISTRY.listTags().length, 68);
  assert.equal(DEFAULT_TAG_BEHAVIOR_REGISTRY.activePackDigest, computeActivePackDigest(WAVE1_DEFAULT_PACK_IDS));

  const all = collectBundlesForPacks(ALL_TAG_PACK_IDS);
  assert.equal(all.bundles.length, 138, 'All packs combined must contain 138 tags');
  const collisionReport = detectTagIdCollisions(all.bundles);
  assert.equal(collisionReport.ok, true, `Duplicate tags found: ${JSON.stringify(collisionReport.duplicateTags)}`);
  assert.equal(collisionReport.uniqueTags, 138);
  assertNoTagIdCollisions(all.bundles);

  // Cleanup 3: zero duplicate @ACT:* IDs across all 138 tags + load-time duplicate rejection
  const actionCollisionReport = detectTagActionIdCollisions(all.bundles);
  assert.equal(
    actionCollisionReport.ok,
    true,
    `Duplicate action IDs found: ${JSON.stringify(actionCollisionReport.duplicateActionIds)}`,
  );
  assert.throws(
    () => assertNoTagIdCollisions([{ tag: '#dup_a' }, { tag: '#dup_a' }]),
    /Duplicate behavior-tree tag IDs detected/,
  );
  const dupReg = createDefaultTagBehaviorRegistry();
  assert.throws(
    () =>
      dupReg.register({
        tag: '#archer',
        domain: 'tactical',
        summary: 'dup',
        actions: [],
        tree: { kind: 'action', id: 'x', actionId: '@ACT:x', label: 'X' },
      }),
    /Duplicate behavior-tree tag "#archer"/,
  );
  assert.equal(
    all.bundles.find((b) => b.tag === '#redacted_vault')?.actions.some((a) => a.actionId === '@ACT:audit_access_log'),
    true,
  );
  assert.equal(
    all.bundles.find((b) => b.tag === '#leakage_risk')?.actions.some((a) => a.actionId === '@ACT:audit_leakage_access_log'),
    true,
  );

  // 21 Parking-Lot candidates remain unactivated
  assert.equal(VOID_RND_PARKING_LOT_TAGS.length, 21);
  const allRegistry = createTagBehaviorRegistryForPacks(['all']);
  for (const parked of VOID_RND_PARKING_LOT_TAGS) {
    assert.equal(allRegistry.get(parked.tag), undefined, `Parking-lot tag ${parked.tag} must not be activated`);
  }

  // Wave 2 digest differs deterministically from Wave 1
  assert.notEqual(allRegistry.activePackDigest, DEFAULT_TAG_BEHAVIOR_REGISTRY.activePackDigest);

  // Cleanup 2: ActionSafetyMeta fail-closed defaults, non-downgradeable confirm, and strict validation
  assert.deepEqual(resolveActionSafetyMeta({ effects: { mut: true } }), {
    riskTier: 'confirm_required',
    requiresConfirm: true,
    privacyBoundary: 'public',
  });
  assert.deepEqual(resolveActionSafetyMeta({ effects: {} }), {
    riskTier: 'read_only',
    requiresConfirm: false,
    privacyBoundary: 'public',
  });
  assert.equal(
    resolveActionSafetyMeta({ safety: { riskTier: 'confirm_required', requiresConfirm: false } }).requiresConfirm,
    true,
    'confirm_required must never allow requiresConfirm:false',
  );
  assert.equal(
    resolveActionSafetyMeta({ safety: { riskTier: 'privacy_restricted', requiresConfirm: false } }).requiresConfirm,
    true,
    'privacy_restricted must never allow requiresConfirm:false',
  );
  assert.throws(
    () => resolveActionSafetyMeta({ safety: { riskTier: 'magic_bypass' } }),
    /Invalid ActionRiskTier/,
  );
  assert.throws(
    () => resolveActionSafetyMeta({ safety: { privacyBoundary: 'open_world' } }),
    /Invalid ActionPrivacyBoundary/,
  );

  // Unified bridge preserves whisper_secret & sealed redaction
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'CARD-PRIV',
      title: 'Private Note',
      sig: 'SEC',
      type: 'SEC',
      tags: ['#redacted_vault'],
      boundary: { state: 'sealed', clearance: 'author-only', epistemicPermMilli: 0, causalPermMilli: 0 },
      content: 'Classified text.',
    },
  });
  const world = engine.store.getWorld('default');
  const playerEval = evaluateUnifiedSmartActions(
    world,
    { actorId: 'player:alice', role: 'player', facts: {}, needs: {} },
    { cardNuid: 'CARD-PRIV' },
  );
  assert.equal(playerEval.cardVisible, false);
  assert.equal(playerEval.available.length, 0);
  const creatorEval = evaluateUnifiedSmartActions(
    world,
    { actorId: 'creator:odin', role: 'creator', facts: {}, needs: {} },
    { cardNuid: 'CARD-PRIV' },
  );
  assert.equal(creatorEval.cardVisible, true);
  assert.ok(creatorEval.available.some((a) => a.actionId === '@ACT:strip_from_exports'));
});
