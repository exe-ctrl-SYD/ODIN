// @target: /packages/core/src/cognition/ymirOrgan.ts [new file] | @lang: typescript | @theory: Want-Driven Freeform LoreScript & Deterministic FSM Control
// @intent: Implement Ymir (13-ymir-sketch.md): @FSM:YmirMood, traced Want selection, immutable Promise Book brakes, Versioned Overlay (propose_only & auto modes), Lesson Diary, observable thoughtLog, and dual Whisper/Ymir queue records.

import {
  DEFAULT_IMMUTABLE_PROMISE_BOOK,
  detectPromiseBookTampering,
  validateProposalEvent,
  type HardVerifierKind,
  type ImmutablePromiseBook,
  type ProposalApprovalState,
  type ProposalEvent,
} from '../lorescript/v5/promises';
import {
  computeSisBrakeFromMimirLessons,
  evaluateBehavioralControlStep,
  type BehavioralControlStepInput,
  type BehavioralControlStepResult,
  type DualControlState,
} from './behavioralControl';

export type YmirMood = 'Idle' | 'Curious' | 'Focused' | 'Resting' | 'Stuck';
export type YmirApprovalMode = 'propose_only' | 'auto';
export type YmirDriveKey = 'calibration_gap' | 'coherence' | 'curiosity' | 'rest';

export const YMIR_MAX_WANT_SHARE = 300 as const;
export const YMIR_PROPOSAL_BUDGET = 3 as const;
export const YMIR_CURIOUS_AT = 400 as const;
export const YMIR_REST_AT = 700 as const;
export const YMIR_WAKE_AT = 200 as const;
export const YMIR_STUCK_AT = 3 as const;

const YMIR_DRIVE_TIE_ORDER: readonly YmirDriveKey[] = [
  'calibration_gap',
  'coherence',
  'curiosity',
  'rest',
];

export interface YmirDriveInput {
  readonly curiosity: number;
  readonly coherence: number;
  readonly rest: number;
  readonly calibration_gap: number;
}

export interface WantTraceEntry {
  readonly id: string;
  readonly drive: YmirDriveKey;
  readonly intensityMilli: number;
  readonly traceRef: string;
  readonly evidenceSummary: string;
}

export interface YmirWantSelectionResult {
  readonly selectedDrive: YmirDriveKey | null;
  readonly selectedTrace: WantTraceEntry | null;
  readonly legalWantMilli: number;
  readonly attentionShareMilli: number;
  readonly shouldDraft: boolean;
  readonly droppedUntracedIds: readonly string[];
  readonly reason: string;
}

export interface YmirKitScores {
  readonly kitA?: number;
  readonly kitB?: number;
  readonly baseline?: number;
  readonly heldOutDeltaMilli?: number;
}

export interface VersionedOverlayEntry {
  readonly version: number;
  readonly proposalId: string;
  readonly wantId: string;
  readonly traceRef: string;
  readonly attentionShareMilli: number;
  readonly draftLoreScript: string;
  readonly sandboxId: string;
  readonly kitScores: YmirKitScores;
  approvalState: ProposalApprovalState;
  readonly mode: YmirApprovalMode;
  readonly hardVerifier: HardVerifierKind | string;
  readonly replayHash: string;
  readonly mainWhisperId: string;
}

export type YmirLessonCategory =
  | 'promise_violation'
  | 'secrecy_violation'
  | 'determinism_violation'
  | 'score_loss'
  | 'dismissed'
  | 'untraced_want';

export interface YmirLessonEntry {
  readonly id: string;
  readonly tick: number;
  readonly wantId: string;
  readonly draftLoreScript: string;
  readonly reason: string;
  readonly category: YmirLessonCategory;
}

export type YmirThoughtPhase =
  | 'want_select'
  | 'mood_step'
  | 'draft'
  | 'sandbox'
  | 'promise_check'
  | 'replay'
  | 'score'
  | 'decision'
  | 'queue'
  | 'mode';

export interface YmirThoughtEntry {
  readonly seq: number;
  readonly tick: number;
  readonly phase: YmirThoughtPhase;
  readonly moodBefore: YmirMood;
  readonly moodAfter: YmirMood;
  readonly guard: string;
  readonly summary: string;
  readonly details?: Readonly<Record<string, unknown>>;
  readonly replayHash: string;
}

export interface YmirQueueItem {
  readonly id: string;
  readonly proposalId: string;
  readonly overlayVersion: number;
  readonly mode: YmirApprovalMode;
  readonly approvalState: ProposalApprovalState;
  readonly wantId: string;
  readonly traceRef: string;
  readonly attentionShareMilli: number;
  readonly summary: string;
  readonly draftLoreScript: string;
  readonly kitScores: YmirKitScores;
  readonly thoughtSeq: number;
  readonly mainWhisperId: string;
  readonly replayHash: string;
}

export interface YmirMainWhisperRecord {
  readonly id: string;
  readonly targetNuid: string;
  readonly kind: 'ymir_proposal';
  readonly source: 'ymir';
  readonly message: string;
  readonly title: string;
  readonly mode: YmirApprovalMode;
  readonly approvalState: ProposalApprovalState;
  readonly overlayVersion: number;
  readonly wantId: string;
  readonly traceRef: string;
  readonly thoughtSeq: number;
  readonly kitScores: YmirKitScores;
}

export interface YmirDualQueueRecords {
  readonly ymirQueueRecord: YmirQueueItem;
  readonly mainWhisperRecord: YmirMainWhisperRecord;
}

export interface YmirOrganSnapshot {
  readonly mood: YmirMood;
  readonly mode: YmirApprovalMode;
  readonly seed: number;
  readonly tick: number;
  readonly proposalsUsed: number;
  readonly proposalBudget: number;
  readonly stuckStreak: number;
  readonly activeOverlayCount: number;
  readonly pendingOverlayCount: number;
  readonly lessonCount: number;
  readonly thoughtCount: number;
  readonly replayHash: string;
}

function clampInt(val: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, Math.trunc(val)));
}

function deterministicRank(seed: number, key: string): number {
  let hash = seed | 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 0x45d9f3b);
    hash ^= hash >>> 16;
  }
  return hash >>> 0;
}

function fnv1aHex(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Implements 13-ymir-sketch.md Want Selection:
 * - Drops wants without a non-empty traceRef into Want Trace Book.
 * - Caps attention share at $MaxWantShare = 300.
 * - Stops drafting when rest >= $RestAt is strongest or proposalsUsed >= $ProposalBudget.
 * - Tie-breaks deterministically by (seed rank, calibration_gap -> coherence -> curiosity -> rest).
 */
export function selectYmirWant(
  drives: YmirDriveInput,
  traces: readonly WantTraceEntry[],
  seed: number,
  proposalsUsed: number,
  maxShare: number = YMIR_MAX_WANT_SHARE,
  budget: number = YMIR_PROPOSAL_BUDGET,
): YmirWantSelectionResult {
  const droppedUntracedIds: string[] = [];
  const legalByDrive: Partial<Record<YmirDriveKey, WantTraceEntry>> = Object.create(null);

  for (const tr of traces) {
    if (!tr || !tr.traceRef || !tr.traceRef.trim()) {
      droppedUntracedIds.push(tr?.id || tr?.drive || 'unknown_want');
      continue;
    }
    const clampedIntensity = clampInt(tr.intensityMilli, 0, 1000);
    const prev = Object.prototype.hasOwnProperty.call(legalByDrive, tr.drive) ? legalByDrive[tr.drive] : undefined;
    if (!prev || clampedIntensity > prev.intensityMilli) {
      legalByDrive[tr.drive] = { ...tr, intensityMilli: clampedIntensity };
    }
  }

  const legalList: WantTraceEntry[] = [];
  for (const key of YMIR_DRIVE_TIE_ORDER) {
    const tr = legalByDrive[key];
    if (tr) legalList.push(tr);
  }

  if (legalList.length === 0) {
    return {
      selectedDrive: null,
      selectedTrace: null,
      legalWantMilli: 0,
      attentionShareMilli: 0,
      shouldDraft: false,
      droppedUntracedIds,
      reason: 'no_traced_wants',
    };
  }

  legalList.sort((a, b) => {
    if (b.intensityMilli !== a.intensityMilli) return b.intensityMilli - a.intensityMilli;
    const rDiff = deterministicRank(seed, a.drive) - deterministicRank(seed, b.drive);
    if (rDiff !== 0) return rDiff;
    return YMIR_DRIVE_TIE_ORDER.indexOf(a.drive) - YMIR_DRIVE_TIE_ORDER.indexOf(b.drive);
  });

  const winner = legalList[0];
  const restMilli = clampInt(drives.rest, 0, 1000);
  const restIsStrongest = winner.drive === 'rest' || restMilli >= YMIR_REST_AT;

  if (proposalsUsed >= budget) {
    return {
      selectedDrive: 'rest',
      selectedTrace: legalByDrive.rest ?? winner,
      legalWantMilli: winner.intensityMilli,
      attentionShareMilli: Math.min(restMilli, maxShare),
      shouldDraft: false,
      droppedUntracedIds,
      reason: 'proposal_budget_exhausted',
    };
  }

  if (winner.drive === 'rest' && restIsStrongest) {
    return {
      selectedDrive: 'rest',
      selectedTrace: winner,
      legalWantMilli: winner.intensityMilli,
      attentionShareMilli: Math.min(winner.intensityMilli, maxShare),
      shouldDraft: false,
      droppedUntracedIds,
      reason: 'rest_strongest_do_not_draft',
    };
  }

  const share = Math.min(winner.intensityMilli, maxShare);
  return {
    selectedDrive: winner.drive,
    selectedTrace: winner,
    legalWantMilli: winner.intensityMilli,
    attentionShareMilli: share,
    shouldDraft: winner.intensityMilli >= YMIR_CURIOUS_AT,
    droppedUntracedIds,
    reason: `selected=${winner.drive}:intensity=${winner.intensityMilli}:share=${share}`,
  };
}

/**
 * Builds dual queue records for BOTH `propose_only` and `auto` modes so every Ymir
 * outcome is visible in BOTH the dedicated Ymir queue AND the main Whisper queue (`[YMIR]`).
 */
export function buildYmirDualQueueRecords(
  entry: VersionedOverlayEntry,
  thoughtSeq: number,
  targetNuid = 'ODIN-RUNE-ROOT-FE-SYD',
): YmirDualQueueRecords {
  const shortSummary = `Ymir v${entry.version} (${entry.mode}, ${entry.approvalState}) for want "${entry.wantId}" [${entry.traceRef}]`;
  const mainMessage =
    `[YMIR] proposal="${entry.proposalId}" | mode="${entry.mode}" | status="${entry.approvalState}"` +
    ` | version="v${entry.version}" | want="${entry.wantId}" | trace="${entry.traceRef}"` +
    ` | thought="${thoughtSeq}" | question="Review Ymir v${entry.version} overlay (${entry.approvalState}): baseline=${entry.kitScores.baseline ?? 'n/a'}, kitB=${entry.kitScores.kitB ?? 'n/a'}?"`;

  return {
    ymirQueueRecord: {
      id: `yq:${entry.proposalId}`,
      proposalId: entry.proposalId,
      overlayVersion: entry.version,
      mode: entry.mode,
      approvalState: entry.approvalState,
      wantId: entry.wantId,
      traceRef: entry.traceRef,
      attentionShareMilli: entry.attentionShareMilli,
      summary: shortSummary,
      draftLoreScript: entry.draftLoreScript,
      kitScores: entry.kitScores,
      thoughtSeq,
      mainWhisperId: entry.mainWhisperId,
      replayHash: entry.replayHash,
    },
    mainWhisperRecord: {
      id: entry.mainWhisperId,
      targetNuid,
      kind: 'ymir_proposal',
      source: 'ymir',
      message: mainMessage,
      title: `[YMIR] v${entry.version}: ${entry.wantId}`,
      mode: entry.mode,
      approvalState: entry.approvalState,
      overlayVersion: entry.version,
      wantId: entry.wantId,
      traceRef: entry.traceRef,
      thoughtSeq,
      kitScores: entry.kitScores,
    },
  };
}

export class YmirOrgan {
  public mood: YmirMood = 'Idle';
  public mode: YmirApprovalMode;
  public seed: number;
  public tick = 0;
  public proposalsUsed = 0;
  public stuckStreak = 0;
  public readonly promiseBook: ImmutablePromiseBook = DEFAULT_IMMUTABLE_PROMISE_BOOK;

  private static readonly MAX_THOUGHT_LOG = 500;
  private static readonly MAX_LESSON_DIARY = 250;
  private static readonly MAX_VERSIONED_OVERLAY = 200;

  private readonly versionedOverlay: VersionedOverlayEntry[] = [];
  private readonly lessonDiary: YmirLessonEntry[] = [];
  private readonly thoughtLog: YmirThoughtEntry[] = [];
  private thoughtSeq = 0;
  private nextLessonSeq = 1;
  private nextOverlayVersion = 1;

  private appendLesson(lesson: Omit<YmirLessonEntry, 'id'>): YmirLessonEntry {
    const entry: YmirLessonEntry = {
      id: `lesson_${this.nextLessonSeq++}`,
      ...lesson,
    };
    this.lessonDiary.push(entry);
    if (this.lessonDiary.length > YmirOrgan.MAX_LESSON_DIARY) {
      this.lessonDiary.splice(0, this.lessonDiary.length - YmirOrgan.MAX_LESSON_DIARY);
    }
    return entry;
  }

  private pushOverlayEntry(entry: VersionedOverlayEntry): void {
    this.versionedOverlay.push(entry);
    if (this.versionedOverlay.length > YmirOrgan.MAX_VERSIONED_OVERLAY) {
      let overflow = this.versionedOverlay.length - YmirOrgan.MAX_VERSIONED_OVERLAY;
      for (let i = 0; i < this.versionedOverlay.length && overflow > 0; ) {
        const st = this.versionedOverlay[i].approvalState;
        if (st !== 'approved' && st !== 'auto_active' && st !== 'pending') {
          this.versionedOverlay.splice(i, 1);
          overflow -= 1;
        } else {
          i += 1;
        }
      }
      if (overflow > 0) {
        this.versionedOverlay.splice(0, overflow);
      }
    }
  }

  constructor(options: { mode?: YmirApprovalMode; seed?: number; initialMood?: YmirMood } = {}) {
    this.mode = options.mode === 'auto' ? 'auto' : 'propose_only';
    this.seed = Math.trunc(options.seed ?? 1);
    this.mood = options.initialMood ?? 'Idle';
  }

  public setMode(mode: YmirApprovalMode): void {
    const prev = this.mode;
    this.mode = mode === 'auto' ? 'auto' : 'propose_only';
    this.appendThought({
      phase: 'mode',
      moodBefore: this.mood,
      moodAfter: this.mood,
      guard: 'mode_switch',
      summary: `Ymir mode switched from ${prev} to ${this.mode} (brakes remain immutable; dual queues active).`,
      details: { previousMode: prev, mode: this.mode },
    });
  }

  public resetSleepBudget(): void {
    this.proposalsUsed = 0;
    this.stuckStreak = 0;
  }

  public getVersionedOverlay(): readonly VersionedOverlayEntry[] {
    return this.versionedOverlay;
  }

  public getLessonDiary(): readonly YmirLessonEntry[] {
    return this.lessonDiary;
  }

  public getThoughtLog(limit?: number): readonly YmirThoughtEntry[] {
    if (limit !== undefined && limit > 0 && this.thoughtLog.length > limit) {
      return this.thoughtLog.slice(this.thoughtLog.length - limit);
    }
    return this.thoughtLog;
  }

  public computeReplayHash(): string {
    const overlaySig = this.versionedOverlay
      .map((o) => `${o.version}:${o.proposalId}:${o.approvalState}:${o.mode}:${o.replayHash}`)
      .join(';');
    const lessonSig = this.lessonDiary.map((l) => `${l.id}:${l.category}:${l.wantId}`).join(';');
    const thoughtSig = this.thoughtLog
      .map((t) => `${t.seq}:${t.phase}:${t.moodBefore}->${t.moodAfter}:${t.guard}`)
      .join(';');
    return fnv1aHex(
      `${this.seed}|${this.mode}|${this.mood}|${this.tick}|${this.proposalsUsed}|${this.stuckStreak}|${overlaySig}|${lessonSig}|${thoughtSig}`,
    );
  }

  public getStateSnapshot(): YmirOrganSnapshot {
    let activeOverlayCount = 0;
    let pendingOverlayCount = 0;
    for (const o of this.versionedOverlay) {
      if (o.approvalState === 'approved' || o.approvalState === 'auto_active') activeOverlayCount += 1;
      else if (o.approvalState === 'pending') pendingOverlayCount += 1;
    }
    return {
      mood: this.mood,
      mode: this.mode,
      seed: this.seed,
      tick: this.tick,
      proposalsUsed: this.proposalsUsed,
      proposalBudget: this.promiseBook.proposalBudget,
      stuckStreak: this.stuckStreak,
      activeOverlayCount,
      pendingOverlayCount,
      lessonCount: this.lessonDiary.length,
      thoughtCount: this.thoughtLog.length,
      replayHash: this.computeReplayHash(),
    };
  }

  private appendThought(input: {
    phase: YmirThoughtPhase;
    moodBefore: YmirMood;
    moodAfter: YmirMood;
    guard: string;
    summary: string;
    details?: Readonly<Record<string, unknown>>;
  }): YmirThoughtEntry {
    this.thoughtSeq += 1;
    const preHash = fnv1aHex(
      `${this.thoughtSeq}|${this.tick}|${input.phase}|${input.moodBefore}|${input.moodAfter}|${input.guard}|${input.summary}`,
    );
    const entry: YmirThoughtEntry = {
      seq: this.thoughtSeq,
      tick: this.tick,
      phase: input.phase,
      moodBefore: input.moodBefore,
      moodAfter: input.moodAfter,
      guard: input.guard,
      summary: input.summary,
      ...(input.details ? { details: input.details } : {}),
      replayHash: preHash,
    };
    this.thoughtLog.push(entry);
    if (this.thoughtLog.length > YmirOrgan.MAX_THOUGHT_LOG) {
      this.thoughtLog.splice(0, this.thoughtLog.length - YmirOrgan.MAX_THOUGHT_LOG);
    }
    return entry;
  }

  /**
   * Advances `@FSM:YmirMood` by one deterministic step according to the exact guard priority
   * in `13-ymir-sketch.md` and logs both Want Selection and the FSM transition in `thoughtLog`.
   */
  public stepMood(
    drives: YmirDriveInput,
    traces: readonly WantTraceEntry[],
    options: {
      proposalResolved?: boolean;
      behavioralControl?: DualControlState;
      behavioralInput?: BehavioralControlStepInput;
      mimirLessons?: unknown;
    } = {},
  ): {
    readonly moodBefore: YmirMood;
    readonly moodAfter: YmirMood;
    readonly guard: string;
    readonly selection: YmirWantSelectionResult;
    readonly thought: YmirThoughtEntry;
    readonly behavioralDecision?: BehavioralControlStepResult;
  } {
    this.tick += 1;
    const moodBefore = this.mood;
    const selection = selectYmirWant(
      drives,
      traces,
      this.seed,
      this.proposalsUsed,
      this.promiseBook.maxWantShareMilli,
      this.promiseBook.proposalBudget,
    );

    for (const dropped of selection.droppedUntracedIds) {
      this.appendLesson({
        tick: this.tick,
        wantId: dropped,
        draftLoreScript: '',
        reason: 'Every want must trace to a real gap or miscalibration.',
        category: 'untraced_want',
      });
    }

    this.appendThought({
      phase: 'want_select',
      moodBefore,
      moodAfter: moodBefore,
      guard: selection.shouldDraft ? 'want_selected' : 'want_held',
      summary: `Want select (${selection.reason}) | droppedUntraced=${selection.droppedUntracedIds.length}`,
      details: {
        selectedDrive: selection.selectedDrive,
        legalWantMilli: selection.legalWantMilli,
        attentionShareMilli: selection.attentionShareMilli,
        proposalsUsed: this.proposalsUsed,
      },
    });

    const rest = clampInt(drives.rest, 0, 1000);
    const legalWant = selection.legalWantMilli;
    const budgetLeft = this.promiseBook.proposalBudget - this.proposalsUsed;
    const proposalResolved = options.proposalResolved === true;

    let moodAfter: YmirMood = moodBefore;
    let guard = 'hold';

    const mimirBrake =
      options.mimirLessons !== undefined
        ? computeSisBrakeFromMimirLessons(options.mimirLessons)
        : undefined;
    const behavioralDecision = options.behavioralControl
      ? evaluateBehavioralControlStep(options.behavioralControl, {
          sesMilli: drives.curiosity,
          ...options.behavioralInput,
          ...(mimirBrake
            ? {
                failureScarsDelta:
                  (options.behavioralInput?.failureScarsDelta ?? 0) + mimirBrake.scarCount,
              }
            : {}),
        })
      : undefined;

    if (behavioralDecision && !behavioralDecision.allowed) {
      moodAfter = 'Idle';
      guard =
        behavioralDecision.decision === 'refractory_cooldown'
          ? 'behavioral_refractory'
          : 'behavioral_sis_brake';
      this.mood = moodAfter;
      const thought = this.appendThought({
        phase: 'mood_step',
        moodBefore,
        moodAfter,
        guard,
        summary: `FSM ${moodBefore} -> ${moodAfter} [${guard}]: ${behavioralDecision.reason}`,
        details: {
          rest,
          legalWant,
          budgetLeft,
          effectiveSesMilli: behavioralDecision.effectiveSesMilli,
          effectiveSisMilli: behavioralDecision.effectiveSisMilli,
        },
      });
      return { moodBefore, moodAfter, guard, selection, thought, behavioralDecision };
    }

    if (moodBefore === 'Idle') {
      if (rest >= YMIR_REST_AT) {
        moodAfter = 'Resting';
        this.stuckStreak = 0;
        guard = 'rest >= 700 / sleep';
      } else if (legalWant >= YMIR_CURIOUS_AT) {
        moodAfter = 'Curious';
        this.stuckStreak = 0;
        guard = 'legal_want >= 400 / raise_curiosity';
      } else {
        this.stuckStreak += 1;
        if (this.stuckStreak >= YMIR_STUCK_AT) {
          moodAfter = 'Stuck';
          guard = 'stuck_streak >= 3 / mark_stuck';
        }
      }
    } else if (moodBefore === 'Curious') {
      if (rest >= YMIR_REST_AT) {
        moodAfter = 'Resting';
        this.stuckStreak = 0;
        guard = 'rest >= 700 / sleep';
      } else if (budgetLeft < 1) {
        moodAfter = 'Resting';
        this.stuckStreak = 0;
        guard = 'budget_left < 1 / rest_after_budget';
      } else if (legalWant >= YMIR_CURIOUS_AT && budgetLeft >= 1) {
        moodAfter = 'Focused';
        this.stuckStreak = 0;
        guard = 'legal_want >= 400 and budget_left >= 1 / select_want, draft';
      } else {
        this.stuckStreak += 1;
        moodAfter = 'Stuck';
        guard = 'legal_want < 400 / mark_stuck';
      }
    } else if (moodBefore === 'Focused') {
      if (this.proposalsUsed >= this.promiseBook.proposalBudget) {
        moodAfter = 'Resting';
        this.stuckStreak = 0;
        guard = 'proposals_used >= 3 / rest_after_budget';
      } else if (rest >= YMIR_REST_AT) {
        moodAfter = 'Resting';
        this.stuckStreak = 0;
        guard = 'rest >= 700 / sleep';
      } else if (proposalResolved && legalWant >= YMIR_CURIOUS_AT) {
        moodAfter = 'Curious';
        this.stuckStreak = 0;
        guard = 'proposal_resolved and legal_want >= 400 / next_want';
      } else if (proposalResolved && legalWant < YMIR_CURIOUS_AT) {
        moodAfter = 'Idle';
        this.stuckStreak = 0;
        guard = 'proposal_resolved and legal_want < 400 / settle';
      } else {
        this.stuckStreak += 1;
        if (this.stuckStreak >= YMIR_STUCK_AT) {
          moodAfter = 'Stuck';
          guard = 'stuck_streak >= 3 / mark_stuck';
        }
      }
    } else if (moodBefore === 'Resting') {
      if (rest <= YMIR_WAKE_AT && legalWant >= YMIR_CURIOUS_AT) {
        moodAfter = 'Curious';
        this.stuckStreak = 0;
        guard = 'rest <= 200 and legal_want >= 400 / wake';
      } else if (rest <= YMIR_WAKE_AT) {
        moodAfter = 'Idle';
        this.stuckStreak = 0;
        guard = 'rest <= 200 / wake';
      }
    } else if (moodBefore === 'Stuck') {
      if (rest >= YMIR_REST_AT) {
        moodAfter = 'Resting';
        this.stuckStreak = 0;
        guard = 'rest >= 700 / sleep';
      } else if (legalWant >= YMIR_CURIOUS_AT) {
        moodAfter = 'Curious';
        this.stuckStreak = 0;
        guard = 'legal_want >= 400 / unstick';
      } else {
        this.stuckStreak += 1;
      }
    }

    this.mood = moodAfter;
    const thought = this.appendThought({
      phase: 'mood_step',
      moodBefore,
      moodAfter,
      guard,
      summary: `FSM ${moodBefore} -> ${moodAfter} [${guard}]`,
      details: { rest, legalWant, budgetLeft, stuckStreak: this.stuckStreak },
    });

    return {
      moodBefore,
      moodAfter,
      guard,
      selection,
      thought,
      ...(behavioralDecision ? { behavioralDecision } : {}),
    };
  }

  /**
   * Records a sandbox-evaluated freeform draft:
   * - Consumes 1 proposal budget slot (up to $ProposalBudget = 3).
   * - Rejects Promise Book tampering, Huginn secrecy failures, non-determinism, or score regressions -> appends to Lesson Diary.
   * - On passing proof in `'propose_only'` mode -> stages `'pending'` in Versioned Overlay.
   * - On passing proof in `'auto'` mode -> stages `'auto_active'` ONLY in Versioned Overlay (canon & weightMilli stay untouched).
   * - Emits dual queue records (dedicated Ymir queue + main Whisper queue `[YMIR]`) in BOTH modes.
   */
  public recordDraftEvaluation(input: {
    proposalId: string;
    wantId: string;
    traceRef: string;
    attentionShareMilli: number;
    draftLoreScript: string;
    sandboxId: string;
    hardVerifier: HardVerifierKind | string;
    kitScores: YmirKitScores;
    promisePassed: boolean;
    secrecyPassed: boolean;
    deterministic: boolean;
    improvedOverBaseline: boolean;
    failureReason?: string;
    targetNuid?: string;
    behavioralControl?: DualControlState;
  }): {
    readonly accepted: boolean;
    readonly overlayEntry?: VersionedOverlayEntry;
    readonly lesson?: YmirLessonEntry;
    readonly dualQueue?: YmirDualQueueRecords;
    readonly thought: YmirThoughtEntry;
    readonly reasons: readonly string[];
    readonly behavioralDecision?: BehavioralControlStepResult;
  } {
    const moodAtStart = this.mood;
    if (this.proposalsUsed >= this.promiseBook.proposalBudget) {
      this.stuckStreak += 1;
      const reason = 'Proposal budget exhausted for this sleep pass ($ProposalBudget = 3).';
      const lesson = this.appendLesson({
        tick: this.tick,
        wantId: input.wantId,
        draftLoreScript: input.draftLoreScript,
        reason,
        category: 'score_loss',
      });
      const thought = this.appendThought({
        phase: 'decision',
        moodBefore: moodAtStart,
        moodAfter: this.mood,
        guard: 'budget_exhausted',
        summary: reason,
      });
      return { accepted: false, lesson, thought, reasons: [reason] };
    }

    this.proposalsUsed += 1;
    const share = clampInt(input.attentionShareMilli, 0, this.promiseBook.maxWantShareMilli);
    const tamper = detectPromiseBookTampering(input.draftLoreScript);

    let failCategory: YmirLessonCategory | null = null;
    const reasons: string[] = [];

    if (tamper.tampered || !input.promisePassed) {
      failCategory = 'promise_violation';
      reasons.push(...tamper.reasons);
      if (input.failureReason && !reasons.includes(input.failureReason)) {
        reasons.push(input.failureReason);
      }
      if (reasons.length === 0) reasons.push('Promise Book check failed.');
    } else if (!input.secrecyPassed) {
      failCategory = 'secrecy_violation';
      reasons.push(input.failureReason || 'Huginn per-observer secrecy check failed.');
    } else if (!input.deterministic) {
      failCategory = 'determinism_violation';
      reasons.push(input.failureReason || 'Double-replay determinism check failed.');
    } else if (
      !input.improvedOverBaseline ||
      (input.kitScores.heldOutDeltaMilli !== undefined && input.kitScores.heldOutDeltaMilli < 0)
    ) {
      failCategory = 'score_loss';
      reasons.push(input.failureReason || 'Draft failed to beat baseline or regressed held-out chain.');
    }

    const nextVersion = this.nextOverlayVersion;
    const initialApproval: ProposalApprovalState = this.mode === 'auto' ? 'auto_active' : 'pending';
    const candidateProposal: ProposalEvent = {
      id: input.proposalId,
      wantId: input.wantId,
      traceRef: input.traceRef,
      sandboxId: input.sandboxId,
      attentionShareMilli: share,
      overlayVersion: nextVersion,
      approvalState: initialApproval,
      hardVerifier: input.hardVerifier,
      draftLoreScript: input.draftLoreScript,
      kitScores: input.kitScores,
      mutatesCanon: false,
      mutatesWeightMilli: false,
    };

    if (!failCategory) {
      const propCheck = validateProposalEvent(candidateProposal, this.promiseBook);
      if (!propCheck.ok) {
        failCategory = 'promise_violation';
        reasons.push(...propCheck.reasons);
      }
    }

    if (failCategory) {
      this.stuckStreak += 1;
      const reasonText = reasons.join(' | ');
      const lesson = this.appendLesson({
        tick: this.tick,
        wantId: input.wantId,
        draftLoreScript: input.draftLoreScript,
        reason: reasonText,
        category: failCategory,
      });
      const thought = this.appendThought({
        phase: 'decision',
        moodBefore: moodAtStart,
        moodAfter: this.mood,
        guard: `reject:${failCategory}`,
        summary: `Rejected "${input.proposalId}" (${failCategory}): ${reasonText}`,
        details: { proposalsUsed: this.proposalsUsed, proposalId: input.proposalId },
      });
      const behavioralDecision = input.behavioralControl
        ? evaluateBehavioralControlStep(input.behavioralControl, { failureScarsDelta: 1 })
        : undefined;
      return {
        accepted: false,
        lesson,
        thought,
        reasons,
        ...(behavioralDecision ? { behavioralDecision } : {}),
      };
    }

    const replayHash = fnv1aHex(
      `${input.proposalId}|${input.wantId}|${input.traceRef}|${share}|${nextVersion}|${initialApproval}|${input.draftLoreScript}`,
    );
    const entry: VersionedOverlayEntry = {
      version: nextVersion,
      proposalId: input.proposalId,
      wantId: input.wantId,
      traceRef: input.traceRef,
      attentionShareMilli: share,
      draftLoreScript: input.draftLoreScript,
      sandboxId: input.sandboxId,
      kitScores: { ...input.kitScores },
      approvalState: initialApproval,
      mode: this.mode,
      hardVerifier: input.hardVerifier,
      replayHash,
      mainWhisperId: `whisper:ymir:${nextVersion}:${input.proposalId}`,
    };
    this.nextOverlayVersion += 1;
    this.pushOverlayEntry(entry);
    this.stuckStreak = 0;

    const thought = this.appendThought({
      phase: 'queue',
      moodBefore: moodAtStart,
      moodAfter: this.mood,
      guard: this.mode === 'auto' ? 'auto_active_overlay' : 'propose_only_staged',
      summary: `Kept Ymir overlay v${nextVersion} (${initialApproval}) & routed to both queues.`,
      details: {
        proposalId: input.proposalId,
        version: nextVersion,
        mode: this.mode,
        approvalState: initialApproval,
        mainWhisperId: entry.mainWhisperId,
      },
    });

    const dualQueue = buildYmirDualQueueRecords(entry, thought.seq, input.targetNuid);
    return {
      accepted: true,
      overlayEntry: entry,
      dualQueue,
      thought,
      reasons: [],
    };
  }

  public approveOverlayVersion(version: number): VersionedOverlayEntry | null {
    const entry = this.versionedOverlay.find((o) => o.version === Math.trunc(version));
    if (!entry || entry.approvalState === 'dismissed') return null;
    entry.approvalState = 'approved';
    this.appendThought({
      phase: 'decision',
      moodBefore: this.mood,
      moodAfter: this.mood,
      guard: 'human_approve',
      summary: `Approved Ymir overlay v${entry.version} (${entry.proposalId}).`,
    });
    return entry;
  }

  public dismissOverlayVersion(version: number, reason = 'Dismissed by reviewer'): VersionedOverlayEntry | null {
    const entry = this.versionedOverlay.find((o) => o.version === Math.trunc(version));
    if (!entry) return null;
    entry.approvalState = 'dismissed';
    this.lessonDiary.push({
      id: `lesson_${this.lessonDiary.length + 1}`,
      tick: this.tick,
      wantId: entry.wantId,
      draftLoreScript: entry.draftLoreScript,
      reason,
      category: 'dismissed',
    });
    this.appendThought({
      phase: 'decision',
      moodBefore: this.mood,
      moodAfter: this.mood,
      guard: 'human_dismiss',
      summary: `Dismissed Ymir overlay v${entry.version} (${entry.proposalId}): ${reason}`,
    });
    return entry;
  }
}

export interface YmirDraftContext {
  readonly drive: YmirDriveKey;
  readonly attentionShareMilli: number;
  readonly traceRef?: string;
  readonly gapTerm?: string;
  readonly tensionA?: string;
  readonly tensionB?: string;
  readonly calibrationHitMilli?: number;
}

/**
 * Generates a deterministic, valid LoreScript v5 draft grounded in Ymir's selected drive
 * and real world/gap context rather than a static comment stub.
 */
export function buildYmirLoreScriptDraft(ctx: YmirDraftContext): string {
  const share = clampInt(ctx.attentionShareMilli, 0, YMIR_MAX_WANT_SHARE);
  const safeTerm = (ctx.gapTerm ?? '').replace(/[\[\]\n\r"']/g, ' ').trim().slice(0, 64);
  const safeA = (ctx.tensionA ?? '').replace(/[\[\]\n\r"']/g, ' ').trim().slice(0, 48);
  const safeB = (ctx.tensionB ?? '').replace(/[\[\]\n\r"']/g, ' ').trim().slice(0, 48);

  if (ctx.drive === 'calibration_gap') {
    const calHit = clampInt(ctx.calibrationHitMilli ?? 500, 100, 950);
    const sink = clampInt(Math.max(200, 1000 - calHit), 150, 450);
    const cap = clampInt(Math.min(850, calHit + 180), 450, 850);
    return [
      '---',
      'lorescript: "5.0"',
      'tbd_policy: warn',
      '---',
      `// Ymir calibration_gap draft (${ctx.traceRef ?? 'calibration'})`,
      `$RumorTbdSink = [${sink}]`,
      `$ConfidenceCap = [${cap}]`,
      `$MaxFocusShare = [${share}]`,
      '',
    ].join('\n');
  }

  if (ctx.drive === 'coherence') {
    const pairNote = safeA && safeB ? `[[${safeA}]]<<tension<<[[${safeB}]]` : '// coherence tension audit';
    return [
      '---',
      'lorescript: "5.0"',
      'tbd_policy: warn',
      '---',
      `// Ymir coherence draft (${ctx.traceRef ?? 'coherence'})`,
      '$RumorTbdSink = [220]',
      '$CoherenceAuditThreshold = [650]',
      `$MaxFocusShare = [${share}]`,
      pairNote,
      '',
    ].join('\n');
  }

  if (ctx.drive === 'curiosity') {
    const queryLine = safeTerm ? `@QUERY:bfs("${safeTerm}", 2)` : '// epistemic gap scan';
    return [
      '---',
      'lorescript: "5.0"',
      'tbd_policy: warn',
      '---',
      `// Ymir curiosity draft (${ctx.traceRef ?? 'curiosity'})`,
      '$RumorTbdSink = [200]',
      '$CuriosityExploreShare = [250]',
      `$MaxFocusShare = [${share}]`,
      queryLine,
      '',
    ].join('\n');
  }

  return [
    '---',
    'lorescript: "5.0"',
    'tbd_policy: warn',
    '---',
    `// Ymir rest consolidation (${ctx.traceRef ?? 'rest'})`,
    '$RumorTbdSink = [200]',
    `$MaxFocusShare = [${share}]`,
    '',
  ].join('\n');
}

export interface YmirOverlayDirectives {
  readonly version: number;
  readonly proposalId: string;
  readonly rumorTbdSinkMilli?: number;
  readonly confidenceCapMilli?: number;
  readonly maxFocusShareMilli?: number;
  readonly coherenceAuditThresholdMilli?: number;
}

/**
 * Extracts bounded integer directives from an approved Ymir overlay entry so the runtime
 * can apply them safely without touching canon or link weightMilli.
 */
export function extractYmirOverlayDirectives(entry: VersionedOverlayEntry): YmirOverlayDirectives {
  const readVar = (name: string, min: number, max: number): number | undefined => {
    const re = new RegExp(`\\$${name}\\s*=\\s*\\[?(-?\\d+)\\]?`);
    const m = re.exec(entry.draftLoreScript);
    if (!m) return undefined;
    const n = Number(m[1]);
    if (!Number.isFinite(n)) return undefined;
    return clampInt(n, min, max);
  };

  const rumorTbdSinkMilli = readVar('RumorTbdSink', 50, 600);
  const confidenceCapMilli = readVar('ConfidenceCap', 300, 950);
  const maxFocusShareMilli = readVar('MaxFocusShare', 50, YMIR_MAX_WANT_SHARE);
  const coherenceAuditThresholdMilli = readVar('CoherenceAuditThreshold', 200, 950);

  return {
    version: entry.version,
    proposalId: entry.proposalId,
    ...(rumorTbdSinkMilli !== undefined ? { rumorTbdSinkMilli } : {}),
    ...(confidenceCapMilli !== undefined ? { confidenceCapMilli } : {}),
    ...(maxFocusShareMilli !== undefined ? { maxFocusShareMilli } : {}),
    ...(coherenceAuditThresholdMilli !== undefined ? { coherenceAuditThresholdMilli } : {}),
  };
}
