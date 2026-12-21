// @target: /scripts/phase6d-everyday-extensions.test.mjs [new file] | @lang: javascript | @theory: Fixed-Point Decay, Constraint Pruning & Fail-Closed Epistemic Presets
// @intent: Verify Phase 6D opt-in everyday extensions: integer milli freshness/maintenance decay, promise & contradiction catcher, one_arm-style constraint facets in GOAP, and Heimdall presets (self, household, guest, work) with zero omniscient bypass.

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_EVERYDAY_HALF_LIFE_TICKS,
  EVERYDAY_CONSTRAINT_FACETS,
  EVERYDAY_HEIMDALL_PRESETS,
  computeIntegerHalfLifeDecayMilli,
  createEngine,
  defaultPermsForBoundaryState,
  detectEverydayPromisesAndContradictions,
  evaluateEverydayBoxLidAccess,
  evaluateEverydayCardFreshness,
  filterWorldForEverydayPreset,
  planEverydayGoal,
} from '../packages/core/dist/index.js';

function makeCard(nuid, title, opts = {}) {
  const state = opts.boundary?.state ?? 'open';
  return {
    id: nuid,
    nuid,
    title,
    type: opts.sig ?? 'CPT',
    sig: opts.sig ?? 'CPT',
    tags: opts.tags ?? ['everyday'],
    content: opts.content ?? `Body for ${title}`,
    fields: opts.fields ?? {},
    ...(opts.fieldMeta ? { fieldMeta: opts.fieldMeta } : {}),
    ...(opts.selfUnawareFields ? { selfUnawareFields: opts.selfUnawareFields } : {}),
    boundary: opts.boundary ?? {
      state,
      ...defaultPermsForBoundaryState(state),
      clearance: 'public',
      summaryDigest: title,
    },
    version: 1,
  };
}

test('6D.1 integer milli freshness/maintenance decay has zero float drift and preserves [TBD]', () => {
  assert.deepEqual(DEFAULT_EVERYDAY_HALF_LIFE_TICKS, {
    oil_change: 90,
    filter: 60,
    pantry: 14,
    medication: 30,
    warranty: 365,
  });

  // Exact integer half-life points across all 5 categories
  for (const [, hl] of Object.entries(DEFAULT_EVERYDAY_HALF_LIFE_TICKS)) {
    assert.equal(computeIntegerHalfLifeDecayMilli(1000, 0, hl), 1000);
    assert.equal(computeIntegerHalfLifeDecayMilli(1000, hl, hl * 2), 707);
    assert.equal(computeIntegerHalfLifeDecayMilli(1000, Math.floor(hl / 2), hl), hl % 2 === 0 ? 707 : 708);
    assert.equal(computeIntegerHalfLifeDecayMilli(1000, hl, hl), 500);
    assert.equal(computeIntegerHalfLifeDecayMilli(1000, hl * 2, hl), 250);
    assert.equal(computeIntegerHalfLifeDecayMilli(1000, hl * 3, hl), 125);
    assert.equal(Number.isInteger(computeIntegerHalfLifeDecayMilli(1000, hl + 3, hl)), true);
  }

  const fresh = evaluateEverydayCardFreshness(
    makeCard('ODIN-ITM-FILTER', 'HVAC Filter', {
      tags: ['filter'],
      fields: { last_serviced_tick: 100 },
    }),
    130,
  );
  assert.equal(fresh.category, 'filter');
  assert.equal(fresh.freshnessMilli, 707);
  assert.equal(fresh.status, 'fresh');
  assert.equal(fresh.needsMaintenance, false);

  const overdue = evaluateEverydayCardFreshness(
    makeCard('ODIN-ITM-MILK', 'Pantry Milk', {
      tags: ['pantry'],
      fields: { last_serviced_tick: 10 },
    }),
    52, // 42 ticks = 3 * 14 -> 125 milli
  );
  assert.equal(overdue.freshnessMilli, 125);
  assert.equal(overdue.status, 'overdue');
  assert.equal(overdue.needsMaintenance, true);

  // [TBD] never coerces to 0
  const unknown = evaluateEverydayCardFreshness(
    makeCard('ODIN-ITM-OIL', 'Car Oil Change', {
      tags: ['oil_change'],
      fields: { last_serviced_tick: '[TBD:last_oil_date]' },
    }),
    200,
  );
  assert.equal(unknown.status, 'tbd_unknown');
  assert.equal(unknown.freshnessMilli, null);
  assert.equal(unknown.needsMaintenance, false);
});

test('6D.2 promise and contradiction catcher emits exact card IDs and source spans while honoring Heimdall', () => {
  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-EVN-DENTIST', 'Dentist Cleaning', {
      fields: {
        scheduled_date: '2026-12-22',
        time_slot: '10:00-11:00',
        source_doc: 'calendar-export.md',
        source_span: 'L12-L14',
      },
    }),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-EVN-SYNC', 'Team Architecture Sync', {
      fields: {
        scheduled_date: '2026-12-22',
        time_slot: '10:30-11:30',
        source_doc: 'work-cal.md',
        source_span: 'L40-L42',
      },
    }),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-EVN-FLIGHT', 'Flight Check-In', {
      fields: {
        scheduled_date: '2026-12-28',
        commitment_id: 'trip-winter',
        source_doc: 'airline-email.txt',
        source_span: 'L3',
      },
    }),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-EVN-HOTEL', 'Hotel Reservation', {
      fields: {
        scheduled_date: '2026-12-29',
        commitment_id: 'trip-winter',
        source_doc: 'hotel-receipt.txt',
        source_span: 'L7',
      },
    }),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-PRJ-PROMISE', 'Return Neighbor Ladder', {
      tags: ['promise'],
      fields: {
        promise_due_date: '2026-12-15',
        promised_to: 'Sam',
        status: 'open',
        source_doc: 'notes.md',
        source_span: 'L88',
      },
    }),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-PRJ-SEALED-PROMISE', 'Private Secret Promise', {
      tags: ['promise'],
      fields: {
        promise_due_date: '2026-12-01',
        promised_to: 'SECRET_PERSON_CANARY',
        status: 'open',
      },
      boundary: {
        state: 'sealed',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
        clearance: 'author-only',
      },
    }),
  });
  engine.commands.link.create({
    actor: 'creator:odin',
    link: {
      id: 'l-trip-date',
      sourceNuid: 'ODIN-EVN-FLIGHT',
      targetNuid: 'ODIN-EVN-HOTEL',
      relationshipType: 'same_event',
      direction: 'bidirectional',
      axis: 'temporal',
    },
  });

  const world = engine.store.getWorld('default');
  const full = detectEverydayPromisesAndContradictions(world, { currentDateIso: '2026-12-21' });
  assert.ok(full.conflicts.some((c) => c.kind === 'commitment_overlap' && c.cardNuids.includes('ODIN-EVN-DENTIST') && c.cardNuids.includes('ODIN-EVN-SYNC')));
  assert.ok(full.conflicts.some((c) => c.kind === 'date_conflict' && c.cardNuids.includes('ODIN-EVN-FLIGHT') && c.cardNuids.includes('ODIN-EVN-HOTEL')));
  const overdue = full.conflicts.find((c) => c.kind === 'unfulfilled_promise' && c.cardNuids.includes('ODIN-PRJ-PROMISE'));
  assert.ok(overdue);
  assert.equal(overdue.sourceSpans[0].sourceDoc, 'notes.md');
  assert.equal(overdue.sourceSpans[0].span, 'L88');

  // External observer must NOT see sealed promise contradiction
  const extReport = detectEverydayPromisesAndContradictions(world, {
    currentDateIso: '2026-12-21',
    observer: 'external:guest',
    role: 'external',
  });
  assert.equal(JSON.stringify(extReport).includes('SECRET_PERSON_CANARY'), false);
  assert.equal(JSON.stringify(extReport).includes('ODIN-PRJ-SEALED-PROMISE'), false);
});

test('6D.3 one_arm-style constraint facets prune incompatible actions pre-search in GOAP', () => {
  assert.deepEqual([...EVERYDAY_CONSTRAINT_FACETS], ['only_30_min', 'car_in_shop', 'offline', 'low_energy']);

  const actions = [
    {
      id: 'drive_to_warehouse',
      cost: 1,
      requiresVehicle: true,
      preconditions: [],
      effects: [{ fact: 'groceries_ready', operation: 'set', value: true }],
    },
    {
      id: 'deep_meal_prep',
      cost: 1,
      durationMinutes: 120,
      preconditions: [],
      effects: [{ fact: 'dinner_ready', operation: 'set', value: true }],
    },
    {
      id: 'cloud_grocery_order',
      cost: 1,
      requiresNetwork: true,
      preconditions: [],
      effects: [{ fact: 'groceries_ready', operation: 'set', value: true }],
    },
    {
      id: 'carry_heavy_crates',
      cost: 1,
      energyCostMilli: 900,
      preconditions: [],
      effects: [{ fact: 'groceries_ready', operation: 'set', value: true }],
    },
    {
      id: 'walk_corner_market',
      cost: 3,
      durationMinutes: 20,
      requiresVehicle: false,
      requiresNetwork: false,
      energyCostMilli: 300,
      preconditions: [],
      effects: [{ fact: 'groceries_ready', operation: 'set', value: true }],
    },
  ];

  const cycle = { contractVersion: 1, id: 'everyday-1', index: 1, seed: 7, elapsedMs: 0 };
  const goal = {
    id: 'goal:get_groceries',
    desiredFacts: [{ fact: 'groceries_ready', operator: 'equals', value: true }],
  };

  // All 4 constraints active prune every incompatible action BEFORE planning search and pick walk_corner_market
  const constrained = planEverydayGoal({
    entityId: 'self',
    cycle,
    facts: {},
    goal,
    actions,
    activeConstraints: ['only_30_min', 'car_in_shop', 'offline', 'low_energy'],
  });
  assert.deepEqual([...constrained.prunedIds].sort(), [
    'carry_heavy_crates',
    'cloud_grocery_order',
    'deep_meal_prep',
    'drive_to_warehouse',
  ]);
  assert.equal(constrained.planResult.ok, true);
  if (constrained.planResult.ok) {
    assert.deepEqual(
      constrained.planResult.plan.steps.map((s) => s.actionId),
      ['walk_corner_market'],
    );
  }
  assert.deepEqual(constrained.prunedReasons.drive_to_warehouse, ['car_in_shop']);
  assert.deepEqual(constrained.prunedReasons.deep_meal_prep, ['only_30_min']);
  assert.deepEqual(constrained.prunedReasons.cloud_grocery_order, ['offline']);
  assert.deepEqual(constrained.prunedReasons.carry_heavy_crates, ['low_energy']);
});

test('6D.4 Heimdall everyday observer presets enforce fail-closed boundaries with zero omniscient bypass', () => {
  for (const id of ['self', 'household', 'guest', 'work']) {
    assert.equal(EVERYDAY_HEIMDALL_PRESETS[id].omniscient, false);
  }

  const engine = createEngine();
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-PUB-HOURS', 'Trash Pickup Schedule', {
      tags: ['public'],
      fields: { day: 'Tuesday' },
    }),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-HH-GROCERIES', 'Shared Grocery List', {
      tags: ['household', 'household_shared'],
      fields: { items: 'milk, eggs' },
      boundary: {
        state: 'open',
        ...defaultPermsForBoundaryState('open'),
        clearance: 'known-to-related',
      },
    }),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-WORK-SPRINT', 'Q1 Roadmap Draft', {
      tags: ['work', 'project'],
      fields: { owner: 'eng' },
      boundary: {
        state: 'open',
        ...defaultPermsForBoundaryState('open'),
        clearance: 'known-to-related',
      },
    }),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-SELF-DIARY', 'Private Personal Journal', {
      tags: ['self', 'personal'],
      fields: { reflection: 'private entry', blind_spot: 'hidden from self' },
      selfUnawareFields: ['blind_spot'],
      boundary: {
        state: 'sealed',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
        clearance: 'hidden',
      },
    }),
  });
  engine.commands.card.create({
    actor: 'creator:odin',
    card: makeCard('ODIN-ISO-LOCKBOX', 'Isolated System Vault', {
      tags: ['self', 'personal'],
      fields: { raw: 'must_never_bypass' },
      boundary: {
        state: 'isolated',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
        clearance: 'hidden',
      },
    }),
  });

  const world = engine.store.getWorld('default');

  // Guest sees ONLY public
  const guestNuids = filterWorldForEverydayPreset(world, 'guest').map((c) => c.nuid);
  assert.deepEqual(guestNuids, ['ODIN-PUB-HOURS']);

  // Household sees public + household ONLY (never work, never self-private, never isolated)
  const hhNuids = filterWorldForEverydayPreset(world, 'household').map((c) => c.nuid);
  assert.deepEqual(hhNuids, ['ODIN-HH-GROCERIES', 'ODIN-PUB-HOURS']);

  // Work sees public + work ONLY (never household, never self-private, never isolated)
  const workNuids = filterWorldForEverydayPreset(world, 'work').map((c) => c.nuid);
  assert.deepEqual(workNuids, ['ODIN-PUB-HOURS', 'ODIN-WORK-SPRINT']);

  // Self sees public + household + work + self-private (with selfUnawareFields stripped), NEVER isolated
  const selfCards = filterWorldForEverydayPreset(world, 'self');
  const selfNuids = selfCards.map((c) => c.nuid);
  assert.deepEqual(selfNuids, ['ODIN-HH-GROCERIES', 'ODIN-PUB-HOURS', 'ODIN-SELF-DIARY', 'ODIN-WORK-SPRINT']);
  const diary = selfCards.find((c) => c.nuid === 'ODIN-SELF-DIARY');
  assert.equal(diary?.fields.reflection, 'private entry');
  assert.equal(diary?.fields.blind_spot, undefined);

  const isoCheck = evaluateEverydayBoxLidAccess(world, world.cards.get('ODIN-ISO-LOCKBOX'), 'self');
  assert.equal(isoCheck.allowed, false);
  assert.equal(isoCheck.reason, 'isolated_denied_no_omniscient_bypass');
});
