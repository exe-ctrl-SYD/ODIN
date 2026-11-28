import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import {
  ActionRegistry,
  SLEEP_GOAP_ACTION_IDS,
  YggdrasilLexicalGraph,
  createEngine,
  createInMemoryStore,
  defaultPermsForBoundaryState,
  planSleepConsolidationGoap,
  recordSleepGoapOutcomes,
  runCoreSleepCycleStep,
} from '../packages/core/dist/index.js';

function makeCard(nuid, title, content, extra = {}) {
  const perms = defaultPermsForBoundaryState('open');
  return {
    nuid,
    id: nuid,
    sig: extra.sig ?? 'CPT',
    type: extra.sig ?? 'CPT',
    templateId: 'concept',
    title,
    content,
    tags: ['anatomy'],
    fields: {
      source_doc: 'anatomy-atlas.md',
      source_tier: 'textbook',
      status: 'provisional',
      confidence_milli: '780',
      source_start: '0',
      source_end: String(content.length),
    },
    boundary: {
      state: 'open',
      ...perms,
      clearance: 'public',
      summaryDigest: title,
    },
  };
}

test('STRIPS/GOAP planner balances discovery vs merges/links and adapts ActionRegistry costs', () => {
  const registry = new ActionRegistry();
  const plan = planSleepConsolidationGoap({
    actionBudget: 12,
    pressure: {
      duplicatesPresent: true,
      unlinkedPresent: true,
      confidenceWorkPresent: true,
      tbdOrDiscoveryPresent: true,
      contextWorkPresent: true,
    },
    registry,
    cycleNumber: 1,
    tick: 1,
  });

  assert.equal(plan.goalId, 'goal_sleep_consolidate_vault');
  assert.ok(plan.plannedActionIds.includes('sleep_merge_duplicates'));
  assert.ok(plan.plannedActionIds.includes('sleep_link_ideas'));
  assert.ok(plan.plannedActionIds.includes('sleep_discover_and_settle_tbd'));
  assert.ok(plan.budgetByJob.discover_and_settle_tbd <= 4, 'Discovery must stay capped so merges/links run');
  assert.ok(plan.budgetByJob.merge_duplicates >= 3);
  assert.ok(plan.budgetByJob.link_ideas >= 3);

  // Record 2 blocked outcomes on discovery & success on merge -> merge becomes strictly cheaper
  recordSleepGoapOutcomes({
    registry,
    plan,
    byJob: {
      merge_duplicates: 2,
      link_ideas: 2,
      revise_confidence: 1,
      discover_and_settle_tbd: 0,
      build_context: 0,
    },
    blockedCount: 1,
    tick: 2,
  });
  const adapted = planSleepConsolidationGoap({
    actionBudget: 12,
    pressure: {
      duplicatesPresent: true,
      unlinkedPresent: true,
      confidenceWorkPresent: true,
      tbdOrDiscoveryPresent: true,
      contextWorkPresent: false,
    },
    registry,
    cycleNumber: 2,
    tick: 2,
  });
  assert.ok(
    adapted.effectiveCosts[SLEEP_GOAP_ACTION_IDS[0]] < adapted.effectiveCosts[SLEEP_GOAP_ACTION_IDS[3]],
    'Successful merges must remain strictly lower cost than blocked discovery',
  );
});

test('runCoreSleepCycleStep with GOAP prevents compound discovery from starving merges & links', () => {
  const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery', timeMode: 'step' } } });
  const engine = createEngine({ store });
  const registry = new ActionRegistry();

  // Seed many recurring 2-word capitalized phrases PLUS duplicate & linkable cards
  const cards = [];
  for (let i = 0; i < 6; i += 1) {
    cards.push(
      makeCard(
        `ODIN-CPT-G00${i}-FE-SYD`,
        `Region Node ${i}`,
        'Cranial Ganglion connects with Dorsal Horn and Lateral Tract inside the brainstem.',
      ),
    );
  }
  cards.push(
    makeCard('ODIN-CPT-DUP1-FE-SYD', 'Optic Nerve', 'Carries visual impulses from the retina.'),
    makeCard('ODIN-CPT-DUP2-FE-SYD', 'optic nerves', 'Plural entry carrying impulses from Optic Nerve.'),
    makeCard(
      'ODIN-CPT-LNK1-FE-SYD',
      'Lateral Geniculate Nucleus',
      'Thalamic relay center receiving direct fibers from Optic Nerve.',
    ),
  );
  engine.commands.yggdrasil.commit({ actor: 'creator:odin', batchId: 'b-goap', cards, links: [] });

  const res = runCoreSleepCycleStep({
    engine,
    worldId: 'default',
    lexicon: new YggdrasilLexicalGraph(),
    commitPolicy: 'auto-high-confidence',
    maxActionsPerCycle: 12,
    actionRegistry: registry,
  });

  assert.equal(res.ok, true);
  assert.ok(res.goapPlan && res.goapPlan.plannedActionIds.length >= 3);
  assert.ok(res.summary.cardsDiscovered <= 4, `Discovery must be capped (got ${res.summary.cardsDiscovered})`);
  assert.ok(res.summary.duplicatesMerged >= 1, `Expected duplicate merge alongside discovery: ${JSON.stringify(res.summary)}`);
  assert.ok(res.summary.linksAdded >= 1, `Expected links added alongside discovery: ${JSON.stringify(res.summary)}`);
});

test('Observatory telemetry captures all systems (Heartbeat, Norn, Sleep GOAP, Cartridge) on disk & HTTP', async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-goap-tel-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDataDir;

  const { server, resetIngestSession, runIdleHeartbeatTick } = await import('../apps/observatory/server.mjs');
  resetIngestSession();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  async function reqJson(route, method = 'GET', body = undefined) {
    const res = await fetch(`${baseUrl}${route}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  }

  try {
    const commitRes = await reqJson('/api/yggdrasil/commit', 'POST', {
      cards: [
        makeCard('ODIN-CPT-T001-FE-SYD', 'Vagus Nerve', 'Regulates autonomic parasympathetic viscera.'),
        makeCard('ODIN-CPT-T002-FE-SYD', 'Nucleus Ambiguus', 'Motor neurons contributing fibers to Vagus Nerve.'),
      ],
      links: [],
    });
    assert.equal(commitRes.status, 200);
    const hbRes = runIdleHeartbeatTick({ trigger: 'manual-test' });
    assert.equal(hbRes.ran, true);
    const nornRes = await reqJson('/api/norn/plan', 'POST', {});
    assert.equal(nornRes.status, 200);
    const cartRes = await reqJson('/api/cartridges/save', 'POST', { name: 'Telemetry Pack', license: 'MIT' });
    assert.equal(cartRes.status, 200);
    const sleepRes = await reqJson('/api/sleep-cycle', 'POST', {
      action: 'step',
      commitPolicy: 'auto-high-confidence',
      useLoopbackLm: false,
    });
    assert.equal(sleepRes.status, 200);

    const telRes = await reqJson('/api/sleep-cycle/telemetry', 'GET');
    assert.equal(telRes.status, 200);
    const tel = telRes.data.telemetry;
    assert.ok(tel.totalEventsLogged >= 4, `Expected >=4 logged telemetry events, got ${tel.totalEventsLogged}`);
    assert.ok(tel.systemActionCounts.Heartbeat >= 1, `Missing Heartbeat in systemActionCounts: ${JSON.stringify(tel.systemActionCounts)}`);
    assert.ok(tel.systemActionCounts.Norn >= 1, `Missing Norn in systemActionCounts: ${JSON.stringify(tel.systemActionCounts)}`);
    assert.ok(tel.systemActionCounts.Cartridge >= 1, `Missing Cartridge in systemActionCounts: ${JSON.stringify(tel.systemActionCounts)}`);
    assert.ok(tel.systemActionCounts['Sleep Cycle'] >= 1, `Missing Sleep Cycle in systemActionCounts: ${JSON.stringify(tel.systemActionCounts)}`);
    assert.ok(Array.isArray(tel.recentGoapPlans) && tel.recentGoapPlans.length >= 2, 'Expected both Sleep STRIPS/GOAP and Norn GOAP plans');
    assert.ok(Array.isArray(tel.recentSystemEvents) && tel.recentSystemEvents.length >= 4);

    const diskPath = path.join(tmpDataDir, 'odin-sleep-telemetry.jsonl');
    assert.ok(fs.existsSync(diskPath), 'Expected telemetry JSONL file on disk');
    const eventTypesOnDisk = new Set(
      fs
        .readFileSync(diskPath, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line).eventType),
    );
    assert.ok(eventTypesOnDisk.has('heartbeat_tick'));
    assert.ok(eventTypesOnDisk.has('norn_plan'));
    assert.ok(eventTypesOnDisk.has('system_action'));
    assert.ok(eventTypesOnDisk.has('sleep_cycle_step'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  }
});
