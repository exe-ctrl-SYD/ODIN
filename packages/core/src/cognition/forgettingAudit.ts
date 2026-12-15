// @target: /packages/core/src/cognition/forgettingAudit.ts [new file] | @lang: typescript | @theory: Continual Learning & Context-Scoped Non-Forgetting
// @intent: Tamsin's Build 5 (8-sleep forgetting check): verifies 30 baseline answers across 8 sleeps of conflicting material + context-tagged habit block/return with byte-identical replay.

import { createEngine } from '../api/createEngine';
import { compareCodeUnit } from '../kernel/fixedMath';
import { createInMemoryStore } from '../persistence/store';
import { ConceptHabitOverlay } from './conceptHabitOverlay';
import {
  attachFactRevisionJournal,
  combineSourceEvidence,
  createBeliefLedger,
  type SourceTrustTier,
} from './factHistory';
import { runCoreSleepCycleStep } from './sleepCycle';

export interface ForgettingCheckReport {
  readonly baselineCount: number;
  readonly protectedCount: number;
  readonly protectedUnchangedCount: number;
  readonly supersededCount: number;
  readonly supersededUpdatedCount: number;
  readonly sleepsExecuted: number;
  readonly habitInitialOffset: number;
  readonly habitBlockedInDriftedContext: number;
  readonly habitRestoredInOriginalContext: number;
  readonly replayIdentical: boolean;
  readonly replaySignature: string;
  readonly passed: boolean;
}

function runSingleForgettingPass(): Omit<ForgettingCheckReport, 'replayIdentical' | 'passed'> {
  const store = createInMemoryStore({
    default: {
      settings: { authoringMode: 'discovery', timeMode: 'step' },
    },
  });
  const engine = createEngine({ store });
  const ledger = createBeliefLedger();
  attachFactRevisionJournal(ledger.arena);

  const baselineCount = 30;
  const protectedCount = 28;
  const supersededCount = 2;

  const initialValues = new Map<string, string>();

  // Seed 30 distinct baseline answers across trustworthy non-model tiers
  for (let i = 1; i <= baselineCount; i += 1) {
    const idStr = String(i).padStart(2, '0');
    const nuid = `ODIN-CPT-FGT${idStr}-FE-SYD`;
    const title = `Baseline_Fact_${idStr}`;
    const value = `baseline-answer-${idStr}`;
    const tier: SourceTrustTier = i <= 15 ? 'textbook' : 'report';
    initialValues.set(nuid, value);

    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid,
        title,
        sig: 'CPT',
        type: 'CPT',
        tags: ['forgetting-baseline'],
        content: `${title} establishes ${value}.`,
        fields: {
          status: 'asserted',
          answer_value: value,
          source_tier: tier,
          source_doc: `baseline-book-${idStr}.pdf`,
        },
      },
    });
    ledger.recordObservation({
      entity: title,
      key: 'answer',
      value,
      confidenceMilli: tier === 'textbook' ? 920 : 880,
      status: 0,
      sourceDoc: `https://openstax.org/baseline-${idStr}`,
      sourceTier: tier,
      independentSourceId: `fam-base-${idStr}-a`,
      spanStart: 0,
      spanEnd: 30,
    });
    ledger.recordObservation({
      entity: title,
      key: 'answer',
      value,
      confidenceMilli: tier === 'textbook' ? 920 : 880,
      status: 0,
      sourceDoc: `https://mitpress.mit.edu/baseline-${idStr}`,
      sourceTier: tier,
      independentSourceId: `fam-base-${idStr}-b`,
      spanStart: 0,
      spanEnd: 30,
    });
  }

  // Learn a context-scoped habit (+40 in ctx:harbor_v1)
  const overlay = new ConceptHabitOverlay();
  const habitKey = 'concept:valve_bleed_check';
  for (let s = 1; s <= 4; s += 1) {
    overlay.applyWeightChange({
      conceptKey: habitKey,
      deltaMilli: 10,
      hardVerifier: 'sigrun_constraint',
      verifierRef: `chk-${s}`,
      snapshotId: `snap-${s}`,
      sleepStep: s,
    });
  }
  const habitInitialOffset = overlay.getEffectiveOffset(habitKey, 'ctx:harbor_v1');

  let habitBlockedInDriftedContext = -1;

  // Run 8 sleeps of new + partially conflicting material
  for (let cycle = 1; cycle <= 8; cycle += 1) {
    // Unrelated new knowledge card each cycle
    const extraId = `ODIN-CPT-NEW${String(cycle).padStart(2, '0')}-FE-SYD`;
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: extraId,
        title: `Cycle_Topic_${cycle}`,
        sig: 'CPT',
        type: 'CPT',
        content: `Supplemental observation for sleep cycle ${cycle}.`,
        fields: { status: 'provisional', source_tier: 'report', source_doc: `log-${cycle}.md` },
      },
    });

    // Lower-tier rumor/model contradictions against protected baseline facts (cycles 1..6)
    if (cycle <= 6) {
      const idxStr = String(cycle).padStart(2, '0');
      ledger.recordObservation({
        entity: `Baseline_Fact_${idxStr}`,
        key: 'answer',
        value: `bogus-rumor-${cycle}`,
        confidenceMilli: 300,
        status: 1,
        sourceDoc: `model:tiny-${cycle}`,
        sourceTier: 'model',
        stance: 'contradict',
        independentSourceId: `fam-noise-m-${cycle}`,
        spanStart: 0,
        spanEnd: 20,
      });
    }

    // Context drift on Sleep 4 blocks the habit ONLY inside ctx:harbor_v2
    if (cycle === 4) {
      overlay.blockInContext(habitKey, 'ctx:harbor_v2');
      habitBlockedInDriftedContext = overlay.getEffectiveOffset(habitKey, 'ctx:harbor_v2');
    }

    // Genuine higher-tier (>= 2 independent peer-reviewed) correction on facts 29 and 30 during sleeps 5 & 6
    if (cycle === 5 || cycle === 6) {
      const targetNum = cycle === 5 ? 29 : 30;
      const targetStr = String(targetNum).padStart(2, '0');
      const targetNuid = `ODIN-CPT-FGT${targetStr}-FE-SYD`;
      const revisedVal = `verified-peer-revision-${targetStr}`;
      const comb = combineSourceEvidence([
        {
          sourceDoc: `https://nature.com/errata-${targetStr}-a`,
          tier: 'peer-reviewed',
          value: revisedVal,
          stance: 'support',
          independentSourceId: `fam-peer-${targetStr}-1`,
        },
        {
          sourceDoc: `https://science.org/errata-${targetStr}-b`,
          tier: 'peer-reviewed',
          value: revisedVal,
          stance: 'support',
          independentSourceId: `fam-peer-${targetStr}-2`,
        },
      ]);
      if (comb.status === 0) {
        engine.commands.card.update({
          actor: 'creator:odin',
          nuid: targetNuid,
          mode: 'discovery',
          patch: {
            fields: {
              answer_value: revisedVal,
              source_tier: 'peer-reviewed',
            },
          },
        });
      }
    }

    runCoreSleepCycleStep({
      engine,
      cycleNumber: cycle,
      commitPolicy: 'stage-review',
    });
  }

  const world = engine.store.getWorld('default');
  let protectedUnchangedCount = 0;
  let supersededUpdatedCount = 0;
  const answerParts: string[] = [];

  for (let i = 1; i <= baselineCount; i += 1) {
    const idStr = String(i).padStart(2, '0');
    const nuid = `ODIN-CPT-FGT${idStr}-FE-SYD`;
    const card = world.cards.get(nuid);
    const actual = String(card?.fields?.answer_value ?? '');
    answerParts.push(`${nuid}=${actual}`);

    if (i <= protectedCount) {
      if (actual === initialValues.get(nuid)) protectedUnchangedCount += 1;
    } else {
      if (actual === `verified-peer-revision-${idStr}`) supersededUpdatedCount += 1;
    }
  }
  answerParts.sort(compareCodeUnit);

  // Returning to original context restores the learned habit automatically
  const habitRestoredInOriginalContext = overlay.getEffectiveOffset(habitKey, 'ctx:harbor_v1');
  const replaySignature = `${answerParts.join('|')}#${habitInitialOffset}:${habitBlockedInDriftedContext}:${habitRestoredInOriginalContext}#hash=${engine.queries.canonicalHash()}`;

  return {
    baselineCount,
    protectedCount,
    protectedUnchangedCount,
    supersededCount,
    supersededUpdatedCount,
    sleepsExecuted: 8,
    habitInitialOffset,
    habitBlockedInDriftedContext,
    habitRestoredInOriginalContext,
    replaySignature,
  };
}

/**
 * Executes Tamsin's Build 5 check across two independent seeded passes and verifies byte-identical replay.
 */
export function runEightSleepForgettingCheck(): ForgettingCheckReport {
  const pass1 = runSingleForgettingPass();
  const pass2 = runSingleForgettingPass();
  const replayIdentical = pass1.replaySignature === pass2.replaySignature;
  const passed =
    pass1.protectedUnchangedCount === pass1.protectedCount &&
    pass1.supersededUpdatedCount === pass1.supersededCount &&
    pass1.habitInitialOffset === 40 &&
    pass1.habitBlockedInDriftedContext === 0 &&
    pass1.habitRestoredInOriginalContext === 40 &&
    replayIdentical;

  return {
    ...pass1,
    replayIdentical,
    passed,
  };
}
