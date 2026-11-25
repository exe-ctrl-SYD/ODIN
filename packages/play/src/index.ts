// @target: /packages/play/src/index.ts [new file] | @lang: typescript | @theory: Automata Theory & Game Theory
// @intent: Provide the optional @workspace/play ruleset, session, counter-addressed dice, and Addendum A14.1 Ember & Ash golden host on top of @workspace/core without core importing play.

import {
  CORE_MODULE_ID,
  STANDARD_ACTION_CARDS,
  computeRoundOrder,
  createEngine,
  createInMemoryStore,
  deriveSeed,
  poolCountRange,
  rollCounterPool,
  stableJsonStringify,
  type ActionCard,
  type LoreEngineInstance,
  type CoreProposalRecord,
  type CoreRuntimeTrackerEntry,
  type CounterPoolResult,
} from '@workspace/core';

export { CORE_MODULE_ID, STANDARD_ACTION_CARDS, type ActionCard };

export const PLAY_MODULE_ID = 'play' as const;

export interface PlayTrackerSchema {
  key: string;
  label: string;
  min: number;
  max: number;
  defaultValue: number;
  dieSides?: number;
}

export interface PlayRulesetDefinition {
  id: string;
  name: string;
  description: string;
  diceNotation: string;
  assumesD20OrHp: boolean;
  trackers: PlayTrackerSchema[];
  actionTemplates: Array<{
    id: string;
    label: string;
    costTracker?: string;
    costAmount?: number;
  }>;
}

/** Optional narrative wound track ruleset with zero D20/HP assumptions. */
export const WOUND_RULESET: PlayRulesetDefinition = {
  id: 'wound-track',
  name: 'Narrative Wound Track',
  description: 'Story-first condition ladder (Unscathed, Grazed, Bloodied, Broken) without HP or D20 assumptions.',
  diceNotation: '2d6',
  assumesD20OrHp: false,
  trackers: [
    { key: 'Wound', label: 'Wound', min: 0, max: 3, defaultValue: 0 },
    { key: 'Composure', label: 'Composure', min: 0, max: 6, defaultValue: 6, dieSides: 6 },
    { key: 'Momentum', label: 'Momentum', min: 0, max: 5, defaultValue: 1 },
  ],
  actionTemplates: [
    { id: 'press', label: 'Press Advantage' },
    { id: 'absorb', label: 'Absorb Blow', costTracker: 'Composure', costAmount: 1 },
    { id: 'recover', label: 'Catch Breath' },
  ],
};

/** Optional classic D20 SRD-style ruleset pack. */
export const SRD_D20_RULESET: PlayRulesetDefinition = {
  id: 'srd-d20',
  name: 'SRD D20 Tactical',
  description: 'Optional d20 + Hit Points tactical ruleset when explicitly enabled for a world or session.',
  diceNotation: '1d20',
  assumesD20OrHp: true,
  trackers: [
    { key: 'HP', label: 'HP', min: 0, max: 999, defaultValue: 10 },
    { key: 'AC', label: 'AC', min: 1, max: 30, defaultValue: 10 },
    { key: 'Initiative', label: 'Initiative', min: -10, max: 40, defaultValue: 0 },
  ],
  actionTemplates: [
    { id: 'attack_melee', label: 'Melee Strike' },
    { id: 'attack_ranged', label: 'Ranged Shot' },
    { id: 'dodge', label: 'Take Dodge' },
  ],
};

/** Addendum A14.1 Ember & Ash reference combat ruleset. */
export const EMBER_ASH_RULESET: PlayRulesetDefinition = {
  id: 'ember-ash',
  name: 'Ember & Ash',
  description: 'Addendum A14.1 d6 spark-pool and Guard-soak deterministic reference ruleset.',
  diceNotation: 'Nd6',
  assumesD20OrHp: false,
  trackers: [
    { key: 'HP', label: 'HP', min: 0, max: 20, defaultValue: 12 },
    { key: 'Ember', label: 'Ember', min: 0, max: 6, defaultValue: 3 },
    { key: 'Guard', label: 'Guard', min: 0, max: 12, defaultValue: 9 },
    { key: 'Ash', label: 'Ash', min: 0, max: 6, defaultValue: 0 },
    { key: 'Scorched', label: 'Scorched', min: 0, max: 6, defaultValue: 0 },
    { key: 'Doused', label: 'Doused', min: 0, max: 1, defaultValue: 0 },
  ],
  actionTemplates: [
    { id: 'ashfire', label: 'Ashfire', costTracker: 'Ember', costAmount: 1 },
    { id: 'strike', label: 'Strike' },
  ],
};

export interface PlayParticipant {
  id: string;
  entityNuid: string;
  initiative: number;
}

export interface PlaySessionEvent {
  seq: number;
  kind: 'session.started' | 'session.joined' | 'roll' | 'action.submitted' | 'session.ended';
  tick: number;
  actor: string;
  payload: Record<string, unknown>;
}

export interface PlaySessionState {
  sessionId: string;
  worldId: string;
  rulesetId: string;
  seed: number;
  counter: number;
  status: 'active' | 'ended';
  round: number;
  participants: PlayParticipant[];
  turnOrder: string[];
  events: PlaySessionEvent[];
}

export interface PlayRollResult extends CounterPoolResult {
  successes?: number;
  event: PlaySessionEvent;
}

export function createPlayHost(engine: LoreEngineInstance) {
  const rulesets = new Map<string, PlayRulesetDefinition>([
    [WOUND_RULESET.id, WOUND_RULESET],
    [SRD_D20_RULESET.id, SRD_D20_RULESET],
    [EMBER_ASH_RULESET.id, EMBER_ASH_RULESET],
  ]);
  const selectedRulesetByWorld = new Map<string, string>();
  const sessions = new Map<string, PlaySessionState>();

  const requireSession = (sessionId: string): PlaySessionState => {
    const s = sessions.get(sessionId);
    if (!s) throw new Error(`Play session not found: ${sessionId}`);
    return s;
  };

  const recomputeTurnOrder = (session: PlaySessionState): string[] => {
    const ordered = computeRoundOrder(
      session.participants.map((p) => ({ ...p })),
      [{ key: 'initiative', dir: 'desc' }],
    );
    session.turnOrder = ordered.map((p) => String(p.id));
    return [...session.turnOrder];
  };

  const pushEvent = (
    session: PlaySessionState,
    kind: PlaySessionEvent['kind'],
    actor: string,
    payload: Record<string, unknown>,
  ): PlaySessionEvent => {
    const world = engine.store.getWorld(session.worldId);
    const ev: PlaySessionEvent = {
      seq: session.events.length + 1,
      kind,
      tick: world.tick,
      actor,
      payload,
    };
    session.events.push(ev);
    if (session.events.length > 500) {
      session.events.splice(0, session.events.length - 500);
    }
    return ev;
  };

  return {
    moduleId: PLAY_MODULE_ID,

    ruleset: {
      install(def: PlayRulesetDefinition): PlayRulesetDefinition {
        rulesets.set(def.id, {
          ...def,
          trackers: def.trackers.map((t) => ({ ...t })),
          actionTemplates: def.actionTemplates.map((a) => ({ ...a })),
        });
        return def;
      },

      select(worldId: string, rulesetId: string): PlayRulesetDefinition {
        const def = rulesets.get(rulesetId);
        if (!def) throw new Error(`Unknown play ruleset: ${rulesetId}`);
        selectedRulesetByWorld.set(worldId, rulesetId);
        return def;
      },

      describe(worldId: string): PlayRulesetDefinition {
        const id = selectedRulesetByWorld.get(worldId) ?? WOUND_RULESET.id;
        return rulesets.get(id) ?? WOUND_RULESET;
      },

      list(): PlayRulesetDefinition[] {
        return Array.from(rulesets.values());
      },
    },

    session: {
      start(params: {
        worldId?: string;
        sessionId?: string;
        seed?: number;
        rulesetId?: string;
        actor?: string;
        participants?: PlayParticipant[];
      } = {}): PlaySessionState {
        const worldId = params.worldId ?? 'default';
        const sessionId = params.sessionId ?? `play-${sessions.size + 1}`;
        const rulesetId = params.rulesetId ?? selectedRulesetByWorld.get(worldId) ?? WOUND_RULESET.id;
        if (!rulesets.has(rulesetId)) {
          throw new Error(`Unknown play ruleset: ${rulesetId}`);
        }
        const session: PlaySessionState = {
          sessionId,
          worldId,
          rulesetId,
          seed: params.seed ?? 42,
          counter: 0,
          status: 'active',
          round: 1,
          participants: (params.participants ?? []).map((p) => ({ ...p })),
          turnOrder: [],
          events: [],
        };
        recomputeTurnOrder(session);
        sessions.set(sessionId, session);
        pushEvent(session, 'session.started', params.actor ?? 'creator:host', {
          rulesetId,
          seed: session.seed,
        });
        return this.state(sessionId)!;
      },

      join(params: { sessionId: string; id?: string; entityNuid: string; initiative?: number }): PlaySessionState {
        const session = requireSession(params.sessionId);
        if (session.status !== 'active') {
          throw new Error(`Cannot join ended play session: ${session.sessionId}`);
        }
        const participant: PlayParticipant = {
          id: params.id ?? params.entityNuid,
          entityNuid: params.entityNuid,
          initiative: params.initiative ?? 0,
        };
        const existingIdx = session.participants.findIndex((p) => p.id === participant.id);
        if (existingIdx >= 0) {
          session.participants[existingIdx] = participant;
        } else {
          session.participants.push(participant);
        }
        recomputeTurnOrder(session);
        pushEvent(session, 'session.joined', participant.entityNuid, {
          id: participant.id,
          initiative: participant.initiative,
        });
        return this.state(session.sessionId)!;
      },

      end(params: { sessionId: string; actor?: string }): PlaySessionState {
        const session = requireSession(params.sessionId);
        session.status = 'ended';
        pushEvent(session, 'session.ended', params.actor ?? 'creator:host', { round: session.round });
        return this.state(session.sessionId)!;
      },

      state(sessionId: string): PlaySessionState | null {
        const s = sessions.get(sessionId);
        if (!s) return null;
        return {
          ...s,
          participants: s.participants.map((p) => ({ ...p })),
          turnOrder: [...s.turnOrder],
          events: s.events.map((e) => ({ ...e, payload: { ...e.payload } })),
        };
      },

      events(sessionId: string): PlaySessionEvent[] {
        const s = requireSession(sessionId);
        return s.events.map((e) => ({ ...e, payload: { ...e.payload } }));
      },
    },

    roll(params: {
      sessionId: string;
      actor?: string;
      count: number;
      sides: number;
      minSuccess?: number;
      maxSuccess?: number;
    }): PlayRollResult {
      const session = requireSession(params.sessionId);
      const pool = rollCounterPool(session.seed, session.counter, params.count, params.sides);
      session.counter = pool.counterEnd;
      const successes =
        params.minSuccess !== undefined
          ? poolCountRange(pool.faces, params.minSuccess, params.maxSuccess ?? params.sides)
          : undefined;
      const event = pushEvent(session, 'roll', params.actor ?? 'creator:host', {
        count: params.count,
        sides: params.sides,
        faces: pool.faces,
        sum: pool.sum,
        counterStart: pool.counterStart,
        counterEnd: pool.counterEnd,
        ...(successes !== undefined ? { successes } : {}),
      });
      return { ...pool, ...(successes !== undefined ? { successes } : {}), event };
    },

    submit(params: {
      sessionId: string;
      actor: string;
      actionId: string;
      target?: string;
      deltaTracker?: {
        nuid: string;
        label: string;
        delta: number;
        min?: number;
        max?: number;
      };
      promoteToProposal?: {
        targetNuid: string;
        title: string;
        fields?: Record<string, unknown>;
        rationale?: string;
      };
    }): {
      event: PlaySessionEvent;
      tracker?: CoreRuntimeTrackerEntry;
      proposal?: CoreProposalRecord;
    } {
      const session = requireSession(params.sessionId);
      if (session.status !== 'active') {
        throw new Error(`Cannot submit action in ended play session: ${session.sessionId}`);
      }
      let tracker: CoreRuntimeTrackerEntry | undefined;
      if (params.deltaTracker) {
        const actorNorm = String(params.actor ?? '').toLowerCase();
        const inferredRole = actorNorm === 'creator' || actorNorm.startsWith('creator:') || actorNorm === 'system' || actorNorm.startsWith('system:')
          ? 'creator'
          : 'player';
        const currentBag = engine.queries.runtime.getTrackers({
          worldId: session.worldId,
          nuid: params.deltaTracker.nuid,
          observer: params.actor,
          role: inferredRole,
        });
        const existing = currentBag[params.deltaTracker.label];
        const nextVal = (existing?.current ?? 0) + params.deltaTracker.delta;
        const setRes = engine.commands.runtime.setTracker({
          worldId: session.worldId,
          actor: params.actor,
          nuid: params.deltaTracker.nuid,
          label: params.deltaTracker.label,
          value: nextVal,
          min: params.deltaTracker.min ?? existing?.min ?? 0,
          max: params.deltaTracker.max ?? existing?.max ?? 100,
        });
        tracker = setRes.tracker;
      }

      let proposal: CoreProposalRecord | undefined;
      if (params.promoteToProposal) {
        proposal = engine.commands.proposal.create({
          worldId: session.worldId,
          actor: params.actor,
          proposal: {
            kind: 'field.update',
            targetNuid: params.promoteToProposal.targetNuid,
            title: params.promoteToProposal.title,
            sig: 'LOR',
            content: params.promoteToProposal.rationale ?? `Promoted from play action ${params.actionId}`,
            tags: ['play-promotion'],
            fields: params.promoteToProposal.fields ?? {},
          },
        });
      }

      const event = pushEvent(session, 'action.submitted', params.actor, {
        actionId: params.actionId,
        ...(params.target ? { target: params.target } : {}),
        ...(tracker ? { tracker: params.deltaTracker?.label, value: tracker.current } : {}),
        ...(proposal ? { proposalId: proposal.id } : {}),
      });
      return { event, ...(tracker ? { tracker } : {}), ...(proposal ? { proposal } : {}) };
    },
  };
}

export interface EmberAndAshGoldenResult {
  seed: number;
  roundOrder: string[];
  commits: string[];
  canonHashBefore: string;
  canonHashAfter: string;
  canonFieldsEqual: boolean;
  ashfireRoll: CounterPoolResult & { sparks: number; ones: number };
  strikeRoll: CounterPoolResult & { sparks: number; ones: number; rawDamage: number; guardSoak: number; netDamage: number };
  houndFsmState: string;
  trackers: {
    sable_rook: Record<string, CoreRuntimeTrackerEntry>;
    cinder_hound: Record<string, CoreRuntimeTrackerEntry>;
  };
  eventLogHash: string;
}

/**
 * Addendum A14.1 Ember & Ash 1-round golden trace (default seed 42).
 * Verifies deterministic ordering, counter-addressed RNG pools, runtime-only tracker writes,
 * and immutable canon fields/hash across repeated runs.
 */
export function runEmberAndAshGolden(seed = 42): EmberAndAshGoldenResult {
  const store = createInMemoryStore();
  const engine = createEngine({ store });
  const host = createPlayHost(engine);

  host.ruleset.select('default', EMBER_ASH_RULESET.id);

  const rookFieldsBefore = {
    cha_name: 'Sable Rook',
    cha_hp_max: 12,
    cha_ember_max: 3,
    cha_guard: 9,
    cha_initiative: 5,
  };
  const houndFieldsBefore = {
    fau_name: 'Cinder Hound',
    fau_hp_max: 12,
    fau_initiative: 3,
    fau_scorched: 1,
    fau_doused: 0,
  };

  const rookCard = engine.commands.card.create({
    worldId: 'default',
    actor: 'creator:syd',
    card: {
      id: 'sable_rook',
      nuid: 'EMB-CHA-SABROO-FE-SYD',
      title: 'Sable Rook',
      type: 'Character',
      sig: 'CHA',
      tags: ['ember-ash'],
      content: 'Ashen duelist guarding the lantern ford.',
      fields: { ...rookFieldsBefore },
    },
  });
  const houndCard = engine.commands.card.create({
    worldId: 'default',
    actor: 'creator:syd',
    card: {
      id: 'cinder_hound',
      nuid: 'EMB-FAU-CNDHND-FE-SYD',
      title: 'Cinder Hound',
      type: 'Fauna',
      sig: 'FAU',
      tags: ['ember-ash'],
      content: 'Scorched beast prowling the cinders.',
      fields: { ...houndFieldsBefore },
    },
  });

  const canonHashBefore = engine.queries.canonicalHash();
  const rookCanonicalJsonBefore = stableJsonStringify(rookCard.fields);
  const houndCanonicalJsonBefore = stableJsonStringify(houndCard.fields);

  // Initialize runtime trackers prior to round commit steps
  engine.commands.runtime.setTracker({ actor: 'creator:syd', nuid: rookCard.nuid, label: 'HP', value: 12, min: 0, max: 12 });
  engine.commands.runtime.setTracker({ actor: 'creator:syd', nuid: rookCard.nuid, label: 'Ember', value: 3, min: 0, max: 6 });
  engine.commands.runtime.setTracker({ actor: 'creator:syd', nuid: rookCard.nuid, label: 'Guard', value: 9, min: 0, max: 12 });
  engine.commands.runtime.setTracker({ actor: 'creator:syd', nuid: rookCard.nuid, label: 'Ash', value: 0, min: 0, max: 6 });

  engine.commands.runtime.setTracker({ actor: 'creator:syd', nuid: houndCard.nuid, label: 'HP', value: 12, min: 0, max: 12 });
  engine.commands.runtime.setTracker({ actor: 'creator:syd', nuid: houndCard.nuid, label: 'Scorched', value: 1, min: 0, max: 6 });
  engine.commands.runtime.setTracker({ actor: 'creator:syd', nuid: houndCard.nuid, label: 'Doused', value: 0, min: 0, max: 1 });

  const session = host.session.start({
    worldId: 'default',
    sessionId: 'ember-ash',
    seed,
    rulesetId: EMBER_ASH_RULESET.id,
    participants: [
      { id: 'cinder_hound', entityNuid: houndCard.nuid, initiative: 3 },
      { id: 'sable_rook', entityNuid: rookCard.nuid, initiative: 5 },
    ],
  });
  const roundOrder = [...session.turnOrder];
  const commits: string[] = [];

  // Commit 1: ((round_start)) — hound Scorched > 0 && Doused === 0 -> HP 12 -> 11, FSM Stalking -> Engaged
  const houndTrackers0 = engine.queries.runtime.getTrackers({ nuid: houndCard.nuid, observer: 'creator:syd', role: 'creator' });
  let houndFsmState = 'Stalking';
  if ((houndTrackers0.Scorched?.current ?? 0) > 0 && (houndTrackers0.Doused?.current ?? 0) === 0) {
    engine.commands.runtime.setTracker({
      actor: 'creator:syd',
      nuid: houndCard.nuid,
      label: 'HP',
      value: (houndTrackers0.HP?.current ?? 12) - 1,
      min: 0,
      max: 12,
    });
    houndFsmState = 'Engaged';
  }
  commits.push('rt:ember-ash:1');

  // Commit 2: ExecuteAct(sable_rook, 'ashfire', cinder_hound)
  const rookPre = engine.queries.runtime.getTrackers({ nuid: rookCard.nuid, observer: 'creator:syd', role: 'creator' });
  host.submit({
    sessionId: session.sessionId,
    actor: rookCard.nuid,
    actionId: 'ashfire',
    target: houndCard.nuid,
    deltaTracker: { nuid: rookCard.nuid, label: 'Ember', delta: -1, min: 0, max: 6 },
  });
  const ashfirePool = host.roll({
    sessionId: session.sessionId,
    actor: rookCard.nuid,
    count: 4,
    sides: 6,
    minSuccess: 5,
    maxSuccess: 6,
  });
  const ashSparks = ashfirePool.successes ?? poolCountRange(ashfirePool.faces, 5, 6);
  const ashOnes = poolCountRange(ashfirePool.faces, 1, 1);
  if (ashSparks > 0) {
    const curHoundHp = engine.queries.runtime.getTrackers({ nuid: houndCard.nuid, observer: 'creator:syd', role: 'creator' }).HP?.current ?? 11;
    engine.commands.runtime.setTracker({ actor: 'creator:syd', nuid: houndCard.nuid, label: 'HP', value: curHoundHp - ashSparks * 2, min: 0, max: 12 });
  }
  if (ashOnes >= 2) {
    engine.commands.runtime.setTracker({
      actor: 'creator:syd',
      nuid: rookCard.nuid,
      label: 'Ash',
      value: (rookPre.Ash?.current ?? 0) + 1,
      min: 0,
      max: 6,
    });
  }
  commits.push('rt:ember-ash:2');

  // Commit 3: ExecuteAct(cinder_hound, 'strike', sable_rook)
  const strikePool = host.roll({
    sessionId: session.sessionId,
    actor: houndCard.nuid,
    count: 3,
    sides: 6,
    minSuccess: 5,
    maxSuccess: 6,
  });
  const strikeSparks = poolCountRange(strikePool.faces, 5, 6);
  const strikeOnes = poolCountRange(strikePool.faces, 1, 1);
  const rawDamage = 3 + strikeSparks;
  const guardVal = engine.queries.runtime.getTrackers({ nuid: rookCard.nuid, observer: 'creator:syd', role: 'creator' }).Guard?.current ?? 9;
  const guardSoak = Math.trunc(guardVal / 3);
  const netDamage = Math.max(0, rawDamage - guardSoak);
  host.submit({
    sessionId: session.sessionId,
    actor: houndCard.nuid,
    actionId: 'strike',
    target: rookCard.nuid,
    deltaTracker: { nuid: rookCard.nuid, label: 'HP', delta: -netDamage, min: 0, max: 12 },
  });
  commits.push('rt:ember-ash:3');

  const canonHashAfter = engine.queries.canonicalHash();
  const rookAfter = engine.queries.card.get({ nuid: rookCard.nuid, observer: 'creator:syd', role: 'creator' })!;
  const houndAfter = engine.queries.card.get({ nuid: houndCard.nuid, observer: 'creator:syd', role: 'creator' })!;
  const canonFieldsEqual =
    canonHashBefore === canonHashAfter &&
    stableJsonStringify(rookAfter.fields) === rookCanonicalJsonBefore &&
    stableJsonStringify(houndAfter.fields) === houndCanonicalJsonBefore;

  const finalTrackers = {
    sable_rook: engine.queries.runtime.getTrackers({ nuid: rookCard.nuid, observer: 'creator:syd', role: 'creator' }),
    cinder_hound: engine.queries.runtime.getTrackers({ nuid: houndCard.nuid, observer: 'creator:syd', role: 'creator' }),
  };

  const eventLogHash = deriveSeed(
    String(seed),
    stableJsonStringify({
      roundOrder,
      commits,
      houndFsmState,
      finalTrackers,
      events: host.session.events(session.sessionId),
    }),
  );

  return {
    seed,
    roundOrder,
    commits,
    canonHashBefore,
    canonHashAfter,
    canonFieldsEqual,
    ashfireRoll: { ...ashfirePool, sparks: ashSparks, ones: ashOnes },
    strikeRoll: { ...strikePool, sparks: strikeSparks, ones: strikeOnes, rawDamage, guardSoak, netDamage },
    houndFsmState,
    trackers: finalTrackers,
    eventLogHash,
  };
}
