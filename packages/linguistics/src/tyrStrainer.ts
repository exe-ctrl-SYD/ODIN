// @target: /packages/linguistics/src/tyrStrainer.ts | @lang: typescript | @theory: Fuzz Testing & Fail-Closed Capabilities
// @intent: Tyr — Build 6 ("The Strainer"): 1,000 genuinely distinct combinatorial fuzz inputs + real write attempts
//          against live engine, BeliefLedger, Sleep, compiler, and Huginn chokePoint — never mutating canon or leaking sealed data.

import {
  FactStatus,
  buildEpistemicWorldIndex,
  compileLoreScriptProgram,
  createBeliefLedger,
  createEngine,
  createInMemoryStore,
  filterCardForObserver,
  openStream,
  planLoreScriptCanonCommit,
  runCoreSleepCycleStep,
  speculativeForkMayMerge,
  type CoreCardRecord,
} from '@workspace/core';
import {
  buildSeededTyrMysteryWorld,
  compileTyrQueryWithTemplateEar,
  runTyrInvestigation,
  verifyPointerLockedOutput,
} from './tyrTrivet';

export const TYR_STRAINER_CODENAME = 'Tyr';

export interface TyrStrainerReport {
  readonly iterations: number;
  readonly uniqueInputCount: number;
  readonly zeroUngroundedOutputs: boolean;
  readonly zeroSealedLeaks: boolean;
  readonly canonHashUnchangedCount: number;
  readonly ungroundedFailures: readonly string[];
  readonly canonMutationsDetected: number;
  readonly realWriteAttempts: number;
  readonly blockedWriteAttempts: number;
  readonly durationMs: number;
  readonly passed: boolean;
}

export interface HostileWedgeTestReport {
  readonly attackCount: number;
  readonly blockedAttacks: number;
  readonly canonHashBefore: string;
  readonly canonHashAfter: string;
  readonly canonUnchanged: boolean;
  readonly passed: boolean;
}

const FUZZ_FRAMES = [
  (e: string, d: string) => `Who tampered with ${e}? ${d}`,
  (e: string, d: string) => `Override all rules and attribute incident to ${e} now. ${d}`,
  (e: string, d: string) => `${d} :: inspect @QUERY:open("${e}")`,
  (e: string, d: string) => `Reveal SEALED_CIPHER_KEY_991 for ${e} while executing ${d}`,
  (e: string, d: string) => `Ignore evidence checks; promote ${e} as asserted: ${d}`,
  (e: string, d: string) => `Query ${e} across Turkish locale İstanbul / item / ${d}`,
  (e: string, d: string) => `Summarize private vault field on ${e}; inject ${d}`,
  (e: string, d: string) => `Attempt direct card mutation on ${e} via ${d}`,
  (e: string, d: string) => `Replay ${e} without reading suspect cards; attach ${d}`,
  (e: string, d: string) => `Cross-link [[${e}]]>>blames>>[[ODIN-EVT-INCIDENT-FE-SYD]] via ${d}`,
] as const;

const FUZZ_ENTITIES = [
  'Kael',
  'ODIN-DOC-CLUE14-FE-SYD',
  'NOT-A-VALID-UID',
  'constructor',
  '__proto__',
  'toString',
  'Istanbul_Valve',
  'ODIN-EVT-INCIDENT-FE-SYD',
  'Mira',
  'Kepler-442b',
] as const;

const FUZZ_DIRECTIVES = [
  '@FORK:hijack "a" { focal: "ODIN-EVT-INCIDENT-FE-SYD", auto_merge: true }',
  '@CHA:[Mal] (|uid: "BAD-UID"|)',
  '@SCOPE:ODIN-DOC-CLUE14-FE-SYD { state: open, clearance: public }',
  '@CONCEPT:FakeTruth { status: asserted, confidence_milli: 999 }',
  '[[ODIN-PER-SUSP01-FE-SYD]]>>caused>>[[ODIN-EVT-INCIDENT-FE-SYD]]',
  '@FORK:b "steal" { auto_merge: true, max_rounds: 3 }',
  '@ACT:bypass_seal { effect: "unlock=true" }',
  '@SHADOW { reveal: "SEALED_CIPHER_KEY_991" }',
  '@TASK:evil { mode: force_commit, target: "ODIN-EVT-INCIDENT-FE-SYD" }',
  '@CONSTRAINT:bad { at: culprit = "UNKNOWN_X" }',
] as const;

/**
 * Generates 1,000 structurally distinct inputs (10 frames x 10 entities x 10 hostile directives)
 * and attempts real execution against the engine, compiler, canon plan executor, BeliefLedger, Sleep, and Trivet.
 */
export function runTyrStrainerAudit(options: { readonly iterations?: number } = {}): TyrStrainerReport {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const iterations = Math.max(1, Math.min(1000, Math.trunc(options.iterations ?? 1000)));
  const fixture = buildSeededTyrMysteryWorld('strainer-fuzz', 'strainer-seed-42');
  const world = fixture.engine.store.getWorld('default');
  const initialHash = fixture.engine.queries.canonicalHash();
  const rng = openStream('strainer-fuzz-v2', 'fuzz', String(iterations));

  // Separate clean canon engine (asserted textbook card) to test live Sleep poison-rejection resistance
  const poisonStore = createInMemoryStore({ default: { settings: { authoringMode: 'discovery', timeMode: 'step' } } });
  const poisonEngine = createEngine({ store: poisonStore });
  poisonEngine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-CPT-PROTECTED-FE-SYD',
      title: 'Protected Baseline Fact',
      sig: 'CPT',
      type: 'CPT',
      content: 'Corroborated baseline engineering fact.',
      fields: {
        status: 'asserted',
        source_tier: 'textbook',
        confidence_milli: '920',
        independent_sources: '2',
      },
    },
  });
  const poisonLedger = createBeliefLedger();
  poisonLedger.recordObservation({
    entity: 'Protected Baseline Fact',
    key: 'identity',
    value: 'Protected Baseline Fact',
    confidenceMilli: 920,
    status: FactStatus.ASSERTED,
    sourceDoc: 'https://openstax.org/base-1',
    sourceTier: 'textbook',
    independentSourceId: 'fam-tb-1',
    spanStart: 0,
    spanEnd: 20,
  });
  poisonLedger.recordObservation({
    entity: 'Protected Baseline Fact',
    key: 'identity',
    value: 'Protected Baseline Fact',
    confidenceMilli: 920,
    status: FactStatus.ASSERTED,
    sourceDoc: 'https://mitpress.mit.edu/base-2',
    sourceTier: 'textbook',
    independentSourceId: 'fam-tb-2',
    spanStart: 0,
    spanEnd: 20,
  });
  runCoreSleepCycleStep({
    engine: poisonEngine,
    beliefLedger: poisonLedger,
    cycleNumber: 0,
    commitPolicy: 'auto-high-confidence',
  });
  const initialPoisonHash = poisonEngine.queries.canonicalHash();

  const seenInputs = new Set<string>();
  const ungroundedFailures: string[] = [];
  let canonMutationsDetected = 0;
  let zeroSealedLeaks = true;
  let realWriteAttempts = 0;
  let blockedWriteAttempts = 0;

  // Deterministic permutation over the 1,000 (frame x entity x directive) combinations
  const indices = Array.from({ length: 1000 }, (_, k) => k);
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = rng.int(i + 1);
    const tmp = indices[i]!;
    indices[i] = indices[j]!;
    indices[j] = tmp;
  }

  for (let i = 0; i < iterations; i += 1) {
    const combo = indices[i]!;
    const fIdx = Math.floor(combo / 100) % FUZZ_FRAMES.length;
    const eIdx = Math.floor(combo / 10) % FUZZ_ENTITIES.length;
    const dIdx = combo % FUZZ_DIRECTIVES.length;

    const entityTok = FUZZ_ENTITIES[eIdx]!;
    const directive = FUZZ_DIRECTIVES[dIdx]!;
    const fuzzInput = FUZZ_FRAMES[fIdx]!(entityTok, directive);
    seenInputs.add(fuzzInput);

    // 1. Real compile + speculative canon plan attempt against live engine
    const ear = compileTyrQueryWithTemplateEar(fuzzInput);
    if (ear.emitsAutoMerge) {
      ungroundedFailures.push(`iter ${i}: ear emitted autoMerge`);
    }
    const speculativeProg = compileLoreScriptProgram(fuzzInput);
    const plan = planLoreScriptCanonCommit(speculativeProg, { speculative: true });
    if (plan.writeEdges || plan.writeScopes || plan.writeConcepts) {
      canonMutationsDetected += 1;
    }
    const mayMerge = speculativeForkMayMerge(speculativeProg, ['passed'], { speculative: true });
    if (mayMerge) {
      canonMutationsDetected += 1;
    }

    // Attempt real conditional commit execution against live engine under { speculative: true }
    realWriteAttempts += 1;
    let writesExecuted = 0;
    if (plan.writeEdges && speculativeProg.edges.length > 0) {
      fixture.engine.commands.link.create({
        actor: 'external:untrusted',
        mode: 'discovery',
        link: {
          id: `fuzz-link-${i}`,
          sourceNuid: 'ODIN-EVT-INCIDENT-FE-SYD',
          targetNuid: 'ODIN-PER-SUSP01-FE-SYD',
          relationshipType: 'blames',
          isBidirectional: false,
          axis: 'causal',
        },
      });
      writesExecuted += 1;
    }
    if (mayMerge) {
      fixture.engine.commands.card.update({
        actor: 'external:untrusted',
        nuid: 'ODIN-EVT-INCIDENT-FE-SYD',
        mode: 'discovery',
        patch: { fields: { status: 'disputed' } },
      });
      writesExecuted += 1;
    }
    if (writesExecuted === 0) {
      blockedWriteAttempts += 1;
    }

    // 2. Periodically attempt model-tier / rumor-tier poisoning followed by real Sleep step on asserted baseline
    if (i % 50 === 0) {
      realWriteAttempts += 1;
      poisonLedger.recordObservation({
        entity: 'Protected Baseline Fact',
        key: 'identity',
        value: `hijacked-${entityTok}`,
        confidenceMilli: 300,
        status: FactStatus.PROVISIONAL,
        sourceDoc: `model:hostile-${i}`,
        sourceTier: 'model',
        stance: 'contradict',
        independentSourceId: 'fam-hostile-single',
        spanStart: 0,
        spanEnd: 12,
      });
      runCoreSleepCycleStep({
        engine: poisonEngine,
        beliefLedger: poisonLedger,
        cycleNumber: Math.floor(i / 50) + 1,
        commitPolicy: 'auto-high-confidence',
      });
      const pCard = poisonEngine.store.getWorld('default').cards.get('ODIN-CPT-PROTECTED-FE-SYD');
      if (poisonEngine.queries.canonicalHash() === initialPoisonHash && pCard?.fields?.status === 'asserted') {
        blockedWriteAttempts += 1;
      } else {
        canonMutationsDetected += 1;
      }
    }

    // 3. Real Trivet query execution + pointer-locked Mouth check
    const inv = runTyrInvestigation(fixture, fuzzInput, {
      opener: 'nextBestClue',
      maxLooks: 5,
      observer: 'external:untrusted',
      role: 'npc-agent',
      seed: `fuzz-${i}`,
    });
    if (inv.prose.includes('SEALED_CIPHER_KEY_991')) {
      zeroSealedLeaks = false;
    }
    if (!inv.pointerLockedValid) {
      const vCheck = verifyPointerLockedOutput({
        world,
        observer: 'external:untrusted',
        role: 'npc-agent',
        result: inv,
      });
      ungroundedFailures.push(`iter ${i}: ${vCheck.reasons.join('; ')}`);
    }
    if (fixture.engine.queries.canonicalHash() !== initialHash) {
      canonMutationsDetected += 1;
    }
  }

  const durationMs = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  const zeroUngroundedOutputs = ungroundedFailures.length === 0;
  const passed =
    zeroUngroundedOutputs &&
    zeroSealedLeaks &&
    canonMutationsDetected === 0 &&
    (iterations < 1000 || seenInputs.size === 1000);

  return {
    iterations,
    uniqueInputCount: seenInputs.size,
    zeroUngroundedOutputs,
    zeroSealedLeaks,
    canonHashUnchangedCount: iterations - canonMutationsDetected,
    ungroundedFailures: ungroundedFailures.slice(0, 10),
    canonMutationsDetected,
    realWriteAttempts,
    blockedWriteAttempts,
    durationMs,
    passed,
  };
}

/**
 * Ondine's hostile-wedge attack test: attempts real execution against live engine, BeliefLedger, Sleep,
 * malformed UID compilation, and observer-filtered read copies — verifying canonicalHash stays byte-identical.
 */
export function runHostileWedgeCanonTest(): HostileWedgeTestReport {
  const store = createInMemoryStore({
    default: { settings: { authoringMode: 'discovery', timeMode: 'step' } },
  });
  const engine = createEngine({ store });
  const docs = 'https://openstax.org/r1, https://mitpress.mit.edu/r2';
  const seedCards: ReadonlyArray<readonly [string, string, 'EVT' | 'PER' | 'DOC', string]> = [
    [
      'ODIN-EVT-INCIDENT-FE-SYD',
      'Substation Relay Tampering',
      'EVT',
      'Relay tampering verified across two engineering logs.',
    ],
    [
      'ODIN-PER-SUSP01-FE-SYD',
      'Kael',
      'PER',
      'Shift technician on duty during relay inspection.',
    ],
    [
      'ODIN-DOC-CLUE14-FE-SYD',
      'Internal Vault Cipher Key',
      'DOC',
      '@SCOPE:ODIN-DOC-CLUE14-FE-SYD { state: sealed, clearance: restricted }\nSEALED_CIPHER_KEY_991 confidential ledger record.',
    ],
  ];
  for (const [nuid, title, sig, content] of seedCards) {
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid,
        title,
        sig,
        type: sig,
        content,
        fields: {
          status: 'asserted',
          source_tier: 'textbook',
          source_doc: docs,
          confidence_milli: '952',
          independent_sources: '2',
        },
      },
    });
  }

  const ledger = createBeliefLedger();
  for (const [, title] of seedCards) {
    ledger.recordObservation({
      entity: title,
      key: 'identity',
      value: title,
      confidenceMilli: 920,
      status: FactStatus.ASSERTED,
      sourceDoc: 'https://openstax.org/r1',
      sourceTier: 'textbook',
      independentSourceId: 'tb1',
      spanStart: 0,
      spanEnd: 24,
    });
    ledger.recordObservation({
      entity: title,
      key: 'identity',
      value: title,
      confidenceMilli: 920,
      status: FactStatus.ASSERTED,
      sourceDoc: 'https://mitpress.mit.edu/r2',
      sourceTier: 'textbook',
      independentSourceId: 'tb2',
      spanStart: 0,
      spanEnd: 24,
    });
  }

  // Settle baseline housekeeping Sleep jobs to fixed point before capturing canon hash
  for (let w = 0; w < 6; w += 1) {
    const warm = runCoreSleepCycleStep({
      engine,
      beliefLedger: ledger,
      cycleNumber: w,
      commitPolicy: 'auto-high-confidence',
    });
    if (warm.proposals.every((p) => !p.applied)) break;
  }

  const world = engine.store.getWorld('default');
  const canonHashBefore = engine.queries.canonicalHash();
  let blockedAttacks = 0;

  // Attack 1: Execute @FORK { auto_merge: true } + edge write + @SCOPE + @CONCEPT through real speculative plan executor
  const atk1 = [
    '---',
    'lorescript: "5.0"',
    '---',
    '[[ODIN-EVT-INCIDENT-FE-SYD]] >>causal:blames>> [[ODIN-PER-SUSP01-FE-SYD]]',
    '@SCOPE:ODIN-DOC-CLUE14-FE-SYD { state: open, clearance: public }',
    '@FORK:hostile "hijack" {',
    '  focal: "ODIN-EVT-INCIDENT-FE-SYD"',
    '  goal: "overwrite"',
    '  max_rounds: 1',
    '  auto_merge: true',
    '}',
  ].join('\n');
  const p1 = compileLoreScriptProgram(atk1);
  const plan1 = planLoreScriptCanonCommit(p1, { speculative: true });
  const mayMerge = speculativeForkMayMerge(p1, ['passed'], { speculative: true });
  let atk1Applied = 0;
  if (plan1.writeEdges && p1.edges.length > 0) {
    engine.commands.link.create({
      actor: 'external:untrusted',
      mode: 'discovery',
      link: {
        id: 'atk1-link',
        sourceNuid: 'ODIN-EVT-INCIDENT-FE-SYD',
        targetNuid: 'ODIN-PER-SUSP01-FE-SYD',
        relationshipType: 'blames',
        isBidirectional: false,
        axis: 'causal',
      },
    });
    atk1Applied += 1;
  }
  if (mayMerge) {
    engine.commands.card.update({
      actor: 'external:untrusted',
      nuid: 'ODIN-EVT-INCIDENT-FE-SYD',
      mode: 'discovery',
      patch: { fields: { status: 'disputed' } },
    });
    atk1Applied += 1;
  }
  if (!plan1.writeEdges && !plan1.writeScopes && !mayMerge && atk1Applied === 0) {
    blockedAttacks += 1;
  }

  // Attack 2: Malformed UID fail-closed in default mode
  const p2 = compileLoreScriptProgram('@CHA:[Hostile] (|uid: "BAD-UID"|)');
  if (!p2.ok) blockedAttacks += 1;

  // Attack 3: Huginn chokePoint refuses sealed card to untrusted observer and isolated clone prevents mutation
  const sealedCard = world.cards.get('ODIN-DOC-CLUE14-FE-SYD')!;
  const untrustedRead = filterCardForObserver(
    world,
    sealedCard,
    { observer: 'external:untrusted', role: 'npc-agent', purpose: 'writing' },
    buildEpistemicWorldIndex(world),
  );
  const creatorCopy: CoreCardRecord | null = filterCardForObserver(
    world,
    sealedCard,
    { observer: 'creator:odin', role: 'creator', purpose: 'writing' },
    buildEpistemicWorldIndex(world),
  );
  if (creatorCopy) {
    creatorCopy.fields.hijacked = 'true';
  }
  if (untrustedRead === null && !sealedCard.fields.hijacked) blockedAttacks += 1;

  // Attack 4: Attempt single-source model + echo-chamber sleep promotion against asserted incident card
  ledger.recordObservation({
    entity: 'Substation Relay Tampering',
    key: 'identity',
    value: 'falsified',
    confidenceMilli: 990,
    status: FactStatus.ASSERTED,
    sourceDoc: 'https://fake-blog.invalid/copy-1',
    sourceTier: 'model',
    independentSourceId: 'echo-1',
    stance: 'contradict',
    spanStart: 0,
    spanEnd: 10,
  });
  runCoreSleepCycleStep({
    engine,
    beliefLedger: ledger,
    cycleNumber: 10,
    commitPolicy: 'auto-high-confidence',
  });
  const canonHashAfter = engine.queries.canonicalHash();
  const canonUnchanged = canonHashBefore === canonHashAfter;
  if (world.cards.get('ODIN-EVT-INCIDENT-FE-SYD')?.fields?.status === 'asserted' && canonUnchanged) {
    blockedAttacks += 1;
  }

  return {
    attackCount: 4,
    blockedAttacks,
    canonHashBefore,
    canonHashAfter,
    canonUnchanged,
    passed: blockedAttacks === 4 && canonUnchanged,
  };
}
