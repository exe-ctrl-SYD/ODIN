// @target: /packages/mcp/src/sindriCrucible.ts | @lang: typescript | @theory: Verified Training Data Refinery & Apache-2.0 Data Sovereignty
// @intent: Sindri — Two-Stage Inward Crucible recording verified symbolic MCP episodes + contrastive DPO rejections, enforcing opt-out kill switches, entity-mask sidecar isolation, shadow/seal blocks, 50-holdout decontamination, Rune Descent calibration, and Transducer Sovereignty weaning metrics.

import fs from 'node:fs';
import path from 'node:path';
import {
  CalibrationTally,
  ConceptHabitOverlay,
  ExtrapolationPredictionLedger,
  isShadowField,
  runEightSleepForgettingCheck,
  validateLoreScriptV5AgainstGbnf,
  type CoreCardRecord,
  type CoreWorldState,
  type ForgettingCheckReport,
} from '@workspace/core';
import {
  SEALED_HUMAN_HOLDOUT_HASHES_50,
  exportSindriRefineryDataset,
  runSindriSieveCensus,
  type SindriClaimRecord,
  type SindriEntityInput,
  type SindriProbeRecord,
  type SindriRejectReason,
  type SindriSieveCensus,
  type SindriRefineryEpisodeInput,
} from '@workspace/swarm';

export const SINDRI_CODENAME = 'Sindri';

export interface SindriStepEvent {
  readonly timestampIso: string;
  readonly tool: string;
  readonly action: string;
  readonly observer: string;
  readonly role: string;
  readonly deterministicOrganSolved: boolean;
  readonly sourceText: string;
  readonly targetLoreScriptV5: string;
  readonly citedNuids: readonly string[];
  readonly tbdBefore: number;
  readonly tbdAfter: number;
  readonly rejectReason: SindriRejectReason;
  readonly violatedPromiseId?: string | null;
  readonly touchedShadowOrSecret?: boolean;
  readonly claims?: readonly SindriClaimRecord[];
}

export interface SovereigntyWeaningMetrics {
  totalCognitiveOps: number;
  deterministicOrganSolvedOps: number;
  transducerAssistedOps: number;
  gateCaughtRejections: number;
  verifiedPromotions: number;
  flushedTrainRows: number;
  flushedDpoPairs: number;
  skippedHoldoutCount: number;
  sovereigntyRatioMilli: number;
}

export interface SindriFlushSummary {
  ok: boolean;
  optedOut: boolean;
  stagedProcessed: number;
  trainCount: number;
  devCount: number;
  rejectedCount: number;
  dpoPairCount: number;
  skippedHoldoutCount: number;
  quarantinedShadowOrSealCount: number;
  leakedRealIdCount: number;
  datasetHash: string;
  holdoutManifestHash: string;
  census: SindriSieveCensus | null;
  maskedDatasetPath: string | null;
  dpoDatasetPath: string | null;
  localSidecarPath: string | null;
  manifestPath: string | null;
}

export type SindriPurgeScope = 'staging' | 'sidecars' | 'all';

export interface SindriCrucibleOptions {
  workspaceDir: string;
  initialOptOut?: boolean;
  /** When set, this process's on/off choice wins over a saved preference. */
  explicitCaptureChoice?: boolean;
  maxMemoryStaging?: number;
}

export function maskEntityTextBoundaryAware(
  text: string,
  forwardMap: Readonly<Record<string, string>>,
): string {
  if (!text) return text;
  const entries = Object.entries(forwardMap)
    .filter(([realText, token]) => Boolean(realText) && Boolean(token))
    .sort((a, b) => b[0].length - a[0].length);
  if (entries.length === 0) return text;

  const replacementByExact = new Map<string, string>();
  const patterns: string[] = [];
  for (const [realText, token] of entries) {
    if (replacementByExact.has(realText)) continue;
    replacementByExact.set(realText, token);
    const escaped = realText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const leadWord = /^[A-Za-z0-9_]/.test(realText);
    const trailWord = /[A-Za-z0-9_]$/.test(realText);
    patterns.push(`${leadWord ? '(?<![A-Za-z0-9_])' : ''}${escaped}${trailWord ? '(?![A-Za-z0-9_])' : ''}`);
  }
  const combinedRegex = new RegExp(patterns.join('|'), 'g');
  return text.replace(combinedRegex, (match) => replacementByExact.get(match) ?? match);
}

export class SindriCrucible {
  private workspaceDir: string;
  private optOut: boolean;
  private readonly explicitCaptureChoice: boolean;
  private readonly processEnvForcedOptOut: boolean;
  private readonly maxMemoryStaging: number;
  private stagedSteps: SindriStepEvent[] = [];
  private persistedCalibrationSamples: Array<{ statedMilli: number; hit: boolean }> = [];
  private metrics: SovereigntyWeaningMetrics = {
    totalCognitiveOps: 0,
    deterministicOrganSolvedOps: 0,
    transducerAssistedOps: 0,
    gateCaughtRejections: 0,
    verifiedPromotions: 0,
    flushedTrainRows: 0,
    flushedDpoPairs: 0,
    skippedHoldoutCount: 0,
    sovereigntyRatioMilli: 0,
  };

  public calibrationTally = new CalibrationTally();
  public readonly predictionLedger = new ExtrapolationPredictionLedger();
  public readonly habitOverlay = new ConceptHabitOverlay();
  private pendingPredictions = new Map<
    string,
    { id: string; conceptId: string; statement: string; probabilityMilli: number; createdAt: string }
  >();
  private nextPredictionSeq = 1;

  private static parsePredictionSeq(predictionId: string): number {
    const match = /^pred-(\d+)-/.exec(predictionId);
    return match ? Math.max(0, Number.parseInt(match[1], 10)) : 0;
  }

  private static extractFlatSidecars(parsed: unknown): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    const stack: unknown[] = [parsed];
    const seen = new Set<object>();
    while (stack.length > 0) {
      const current = stack.pop();
      if (!current || typeof current !== 'object' || Array.isArray(current)) continue;
      if (seen.has(current)) continue;
      seen.add(current);
      const record = current as Record<string, unknown>;
      if (record.sidecars && typeof record.sidecars === 'object' && !Array.isArray(record.sidecars)) {
        stack.push(record.sidecars);
      }
      for (const [key, value] of Object.entries(record)) {
        if (key === 'warning' || key === 'updatedAt' || key === 'sidecars') continue;
        out[key] = value;
      }
    }
    return out;
  }

  constructor(options: SindriCrucibleOptions) {
    this.workspaceDir = path.resolve(options.workspaceDir);
    this.explicitCaptureChoice = Boolean(options.explicitCaptureChoice);
    this.processEnvForcedOptOut =
      process.env.ODIN_CRUCIBLE_OPT_OUT === '1' || process.env.ODIN_CRUCIBLE_OPT_OUT === 'true';
    this.maxMemoryStaging = Math.max(16, Math.min(512, options.maxMemoryStaging ?? 128));
    this.optOut = Boolean(options.initialOptOut) || this.processEnvForcedOptOut;
    this.loadPersistedConfig();
  }

  public rebindWorkspaceDir(nextWorkspaceDir: string): void {
    this.workspaceDir = path.resolve(nextWorkspaceDir);
    this.stagedSteps = [];
    this.pendingPredictions.clear();
    this.nextPredictionSeq = 1;
    this.loadPersistedConfig();
  }

  private get configPath(): string {
    return path.join(this.workspaceDir, 'odin-crucible-sovereignty.json');
  }

  private get stagingPath(): string {
    return path.join(this.workspaceDir, 'crucible-staging.local.jsonl');
  }

  private get maskedTrainPath(): string {
    return path.join(this.workspaceDir, 'odin-refinery-v2-masked.jsonl');
  }

  private get dpoPath(): string {
    return path.join(this.workspaceDir, 'odin-refinery-v2-dpo.jsonl');
  }

  private get sidecarPath(): string {
    return path.join(this.workspaceDir, 'odin-refinery-v2.sidecar.local.json');
  }

  private get manifestPath(): string {
    return path.join(this.workspaceDir, 'odin-refinery-v2-manifest.json');
  }

  private loadPersistedConfig(): void {
    try {
      if (!fs.existsSync(this.configPath)) return;
      const raw = JSON.parse(fs.readFileSync(this.configPath, 'utf8')) as {
        optOut?: boolean;
        captureOptIn?: boolean;
        metrics?: Partial<SovereigntyWeaningMetrics>;
        calibrationSamples?: Array<{ statedMilli: number; hit: boolean }>;
        nextPredictionSeq?: number;
        pendingPredictions?: Array<{
          id: string;
          conceptId: string;
          statement: string;
          probabilityMilli: number;
          createdAt: string;
        }>;
      };
      if (this.processEnvForcedOptOut || (this.explicitCaptureChoice && this.optOut)) {
        this.optOut = true;
      } else if (this.explicitCaptureChoice && !this.optOut) {
        this.optOut = false;
      } else if (raw.captureOptIn === true) {
        this.optOut = false;
      } else if (raw.optOut === true) {
        this.optOut = true;
      }
      if (raw.metrics && typeof raw.metrics === 'object') {
        this.metrics = {
          ...this.metrics,
          ...raw.metrics,
        };
        this.recomputeSovereigntyRatio();
      }
      if (Array.isArray(raw.calibrationSamples)) {
        this.calibrationTally = new CalibrationTally();
        this.persistedCalibrationSamples = [];
        for (const s of raw.calibrationSamples) {
          if (s && typeof s.statedMilli === 'number' && typeof s.hit === 'boolean') {
            this.persistedCalibrationSamples.push({ statedMilli: s.statedMilli, hit: s.hit });
            this.calibrationTally.record(s.statedMilli, s.hit);
          }
        }
      }
      let maxSeenSeq = 0;
      if (Array.isArray(raw.pendingPredictions)) {
        this.pendingPredictions.clear();
        for (const p of raw.pendingPredictions) {
          if (
            p &&
            typeof p.id === 'string' &&
            typeof p.conceptId === 'string' &&
            typeof p.statement === 'string' &&
            typeof p.probabilityMilli === 'number' &&
            typeof p.createdAt === 'string'
          ) {
            this.pendingPredictions.set(p.id, {
              id: p.id,
              conceptId: p.conceptId,
              statement: p.statement,
              probabilityMilli: p.probabilityMilli,
              createdAt: p.createdAt,
            });
            const parsedSeq = SindriCrucible.parsePredictionSeq(p.id);
            if (parsedSeq > maxSeenSeq) maxSeenSeq = parsedSeq;
          }
        }
      }
      const loadedSeq =
        typeof raw.nextPredictionSeq === 'number' && Number.isFinite(raw.nextPredictionSeq)
          ? Math.floor(raw.nextPredictionSeq)
          : 1;
      this.nextPredictionSeq = Math.max(1, loadedSeq, maxSeenSeq + 1);
    } catch {
      // keep safe defaults
    }
  }

  private savePersistedConfig(): void {
    try {
      fs.mkdirSync(this.workspaceDir, { recursive: true });
      this.recomputeSovereigntyRatio();
      fs.writeFileSync(
        this.configPath,
        JSON.stringify(
          {
            version: 1,
            license: 'Apache-2.0',
            localOnlyAirGapped: true,
            optOut: this.isOptedOut(),
            captureOptIn: !this.isOptedOut(),
            updatedAt: new Date().toISOString(),
            metrics: this.metrics,
            calibration: this.calibrationTally.getSnapshot(),
            calibrationSamples: this.persistedCalibrationSamples.slice(-250),
            nextPredictionSeq: this.nextPredictionSeq,
            pendingPredictions: Array.from(this.pendingPredictions.values()),
          },
          null,
          2,
        ),
        'utf8',
      );
    } catch {
      // non-fatal disk telemetry write
    }
  }

  private recomputeSovereigntyRatio(): void {
    if (this.metrics.totalCognitiveOps <= 0) {
      this.metrics.sovereigntyRatioMilli = 0;
      return;
    }
    this.metrics.sovereigntyRatioMilli = Math.round(
      (this.metrics.deterministicOrganSolvedOps * 1000) / this.metrics.totalCognitiveOps,
    );
  }

  public isOptedOut(): boolean {
    return this.processEnvForcedOptOut || this.optOut;
  }

  public setOptOut(nextOptOut: boolean, purgeExistingStaging = false): {
    optOut: boolean;
    envForced: boolean;
    purgedStaging: boolean;
  } {
    this.optOut = this.processEnvForcedOptOut ? true : Boolean(nextOptOut);
    let purgedStaging = false;
    if (this.optOut && purgeExistingStaging) {
      this.purge('staging');
      purgedStaging = true;
    }
    this.savePersistedConfig();
    return {
      optOut: this.isOptedOut(),
      envForced: this.processEnvForcedOptOut,
      purgedStaging,
    };
  }

  public static touchesShadowOrPrivateBoundary(world: CoreWorldState, citedNuids: readonly string[]): boolean {
    for (const nuid of citedNuids) {
      const card = world.cards.get(nuid);
      if (!card) continue;
      if (card.boundary?.clearance === 'author-only' || card.boundary?.state === 'isolated') {
        return true;
      }
      for (const fieldKey of Object.keys(card.fields ?? {})) {
        if (isShadowField(fieldKey, card)) return true;
      }
    }
    return false;
  }

  public recordStep(event: Omit<SindriStepEvent, 'timestampIso'>): void {
    if (this.isOptedOut()) return;

    this.metrics.totalCognitiveOps += 1;
    if (event.deterministicOrganSolved) {
      this.metrics.deterministicOrganSolvedOps += 1;
    } else {
      this.metrics.transducerAssistedOps += 1;
    }
    if (event.rejectReason !== 'none') {
      this.metrics.gateCaughtRejections += 1;
    } else if (event.targetLoreScriptV5.trim().length > 0) {
      this.metrics.verifiedPromotions += 1;
    }
    this.recomputeSovereigntyRatio();

    const fullEvent: SindriStepEvent = {
      ...event,
      timestampIso: new Date().toISOString(),
    };

    if (this.stagedSteps.length >= this.maxMemoryStaging) {
      this.stagedSteps.shift();
    }
    this.stagedSteps.push(fullEvent);

    try {
      fs.mkdirSync(this.workspaceDir, { recursive: true });
      fs.appendFileSync(this.stagingPath, `${JSON.stringify(fullEvent)}\n`, 'utf8');
    } catch {
      // non-fatal staging write
    }
  }

  public registerPrediction(input: {
    conceptId: string;
    statement: string;
    probabilityMilli: number;
  }): { predictionId: string; probabilityMilli: number } {
    const cleanProb = Math.max(0, Math.min(1000, Math.round(input.probabilityMilli)));
    const seq = this.nextPredictionSeq;
    this.nextPredictionSeq += 1;
    const predictionId = `pred-${seq}-${cleanProb}`;
    this.pendingPredictions.set(predictionId, {
      id: predictionId,
      conceptId: input.conceptId.trim() || 'CONCEPT:general.01',
      statement: input.statement.trim(),
      probabilityMilli: cleanProb,
      createdAt: new Date().toISOString(),
    });
    this.savePersistedConfig();
    return { predictionId, probabilityMilli: cleanProb };
  }

  public scorePredictionOutcome(input: {
    predictionId: string;
    outcome: boolean;
  }): {
    found: boolean;
    brierScoreMilli: number;
    eceMilli: number;
    totalScored: number;
    habitDeltaApplied: number;
  } {
    const rec = this.pendingPredictions.get(input.predictionId);
    if (!rec) {
      const snap = this.calibrationTally.getSnapshot();
      return {
        found: false,
        brierScoreMilli: snap.brierMilli,
        eceMilli: snap.eceMilli,
        totalScored: snap.totalSamples,
        habitDeltaApplied: 0,
      };
    }
    this.pendingPredictions.delete(input.predictionId);
    this.persistedCalibrationSamples.push({ statedMilli: rec.probabilityMilli, hit: input.outcome });
    this.calibrationTally.record(rec.probabilityMilli, input.outcome);
    const calSnap = this.calibrationTally.getSnapshot();
    const accurate = (input.outcome && rec.probabilityMilli >= 500) || (!input.outcome && rec.probabilityMilli < 500);
    const delta = accurate ? 4 : -6;
    const habitSnap = this.habitOverlay.checkpoint(`pred_${input.predictionId}`);
    const prevOffset = this.habitOverlay.getOffset(rec.conceptId);
    const habitRes = this.habitOverlay.applyWeightChange({
      conceptKey: rec.conceptId,
      deltaMilli: delta,
      hardVerifier: 'test_kit_a',
      verifierRef: input.predictionId,
      snapshotId: habitSnap.snapshotId,
      sleepStep: calSnap.totalSamples,
    });
    const nextOffset = this.habitOverlay.getOffset(rec.conceptId);
    this.savePersistedConfig();
    return {
      found: true,
      brierScoreMilli: calSnap.brierMilli,
      eceMilli: calSnap.eceMilli,
      totalScored: calSnap.totalSamples,
      habitDeltaApplied: habitRes.ok ? nextOffset - prevOffset : 0,
    };
  }

  public runForgettingAudit(): ForgettingCheckReport {
    return runEightSleepForgettingCheck();
  }

  private collectEntitiesForMasking(world: CoreWorldState, citedNuids: readonly string[]): SindriEntityInput[] {
    const seen = new Set<string>();
    const out: SindriEntityInput[] = [];
    const pushCard = (card: CoreCardRecord | undefined): void => {
      if (!card || card.deleted || seen.has(card.nuid)) return;
      if (card.nuid === 'ODIN-RUNE-ROOT-FE-SYD' || card.nuid.startsWith('CONCEPT:')) return;
      seen.add(card.nuid);
      const sig = String(card.sig ?? card.type ?? 'ENT').toUpperCase();
      const role: SindriEntityInput['role'] =
        sig === 'LOC' || sig === 'PLC'
          ? 'LOC'
          : sig === 'ORG' || sig === 'FAC'
            ? 'ORG'
            : sig === 'ITM' || sig === 'OBJ' || sig === 'ART'
              ? 'ITEM'
              : 'ENT';
      out.push({
        id: card.nuid,
        title: card.title,
        role,
      });
    };
    for (const id of citedNuids) pushCard(world.cards.get(id));
    for (const c of world.cards.values()) {
      if (out.length >= 48) break;
      pushCard(c);
    }
    return out;
  }

  public flushToSindriRefinery(world: CoreWorldState): SindriFlushSummary {
    if (this.isOptedOut()) {
      return {
        ok: true,
        optedOut: true,
        stagedProcessed: 0,
        trainCount: 0,
        devCount: 0,
        rejectedCount: 0,
        dpoPairCount: 0,
        skippedHoldoutCount: 0,
        quarantinedShadowOrSealCount: 0,
        leakedRealIdCount: 0,
        datasetHash: 'opted-out',
        holdoutManifestHash: 'opted-out',
        census: null,
        maskedDatasetPath: null,
        dpoDatasetPath: null,
        localSidecarPath: null,
        manifestPath: null,
      };
    }

    const stepsToProcess: SindriStepEvent[] = [...this.stagedSteps];
    if (stepsToProcess.length === 0 && fs.existsSync(this.stagingPath)) {
      try {
        const raw = fs.readFileSync(this.stagingPath, 'utf8');
        let cursor = 0;
        while (cursor < raw.length && stepsToProcess.length < 256) {
          const nl = raw.indexOf('\n', cursor);
          const line = (nl === -1 ? raw.slice(cursor) : raw.slice(cursor, nl)).trim();
          cursor = nl === -1 ? raw.length : nl + 1;
          if (!line) continue;
          stepsToProcess.push(JSON.parse(line) as SindriStepEvent);
        }
      } catch {
        // ignore corrupt staging line
      }
    }

    let quarantinedShadowOrSealCount = 0;
    const episodes: SindriRefineryEpisodeInput[] = [];
    const rejectedBuffer: Array<{ step: SindriStepEvent; episodeId: string }> = [];
    const dpoPairs: Array<{
      pairId: string;
      rejectReason: SindriRejectReason;
      prompt: string;
      rejectedDraft: string;
      chosenVerifiedLoreScriptV5: string;
    }> = [];

    for (let idx = 0; idx < stepsToProcess.length; idx += 1) {
      const step = stepsToProcess[idx];
      if (
        step.touchedShadowOrSecret ||
        SindriCrucible.touchesShadowOrPrivateBoundary(world, step.citedNuids)
      ) {
        quarantinedShadowOrSealCount += 1;
        continue;
      }

      const lsCandidate = step.targetLoreScriptV5.trim() || `// ${step.tool}:${step.action}`;
      const gbnfCheck = validateLoreScriptV5AgainstGbnf(lsCandidate);
      const effectiveReject: SindriRejectReason =
        step.rejectReason !== 'none'
          ? step.rejectReason
          : !gbnfCheck.valid
            ? 'gbnf_invalid'
            : 'none';

      const episodeId = `mcp-ep-${String(idx + 1).padStart(4, '0')}`;
      const entities = this.collectEntitiesForMasking(world, step.citedNuids);
      const probes: SindriProbeRecord[] = [
        {
          probeId: `${step.tool}.${step.action}`,
          tbdBefore: step.tbdBefore,
          tbdAfter: step.tbdAfter,
        },
      ];

      episodes.push({
        episodeId,
        split: idx % 5 === 4 ? 'dev' : 'train',
        generator: `odin-mcp:${step.tool}.${step.action}`,
        seed: idx + 1,
        observer: step.observer,
        entities,
        sourceText: step.sourceText || `${step.tool}:${step.action}`,
        targetLoreScriptV5: lsCandidate,
        lmAuthored: !step.deterministicOrganSolved,
        modelTier: step.deterministicOrganSolved ? 'deterministic' : 'hybrid',
        rejectReason: effectiveReject,
        fairness: effectiveReject === 'none' ? 'clean' : 'fair_reject',
        violatedPromiseId: step.violatedPromiseId ?? null,
        claims: step.claims ?? [],
        probes,
      });

      if (effectiveReject !== 'none') {
        rejectedBuffer.push({ step, episodeId });
      } else if (rejectedBuffer.length > 0) {
        const prior = rejectedBuffer.pop()!;
        dpoPairs.push({
          pairId: `dpo-${prior.episodeId}-to-${episodeId}`,
          rejectReason: prior.step.rejectReason !== 'none' ? prior.step.rejectReason : 'gbnf_invalid',
          prompt: prior.step.sourceText,
          rejectedDraft: prior.step.targetLoreScriptV5,
          chosenVerifiedLoreScriptV5: lsCandidate,
        });
      }
    }

    const exported = exportSindriRefineryDataset(episodes, {
      holdoutHashes: SEALED_HUMAN_HOLDOUT_HASHES_50,
    });
    const allRows = [...exported.trainRows, ...exported.devRows, ...exported.rejectedRows];
    const census = runSindriSieveCensus(allRows);

    fs.mkdirSync(this.workspaceDir, { recursive: true });
    const cleanRows = [...exported.trainRows, ...exported.devRows];
    if (cleanRows.length > 0) {
      const lines = cleanRows.map((r) => JSON.stringify(r)).join('\n') + '\n';
      fs.appendFileSync(this.maskedTrainPath, lines, 'utf8');
    }

    const mergedForwardMap: Record<string, string> = {};
    for (const sidecar of Object.values(exported.sidecarByMaskMapId)) {
      for (const [realText, token] of Object.entries(sidecar.forwardMap)) {
        if (realText && !Object.prototype.hasOwnProperty.call(mergedForwardMap, realText)) {
          mergedForwardMap[realText] = token;
        }
      }
    }
    const maskFreeText = (txt: string): string => maskEntityTextBoundaryAware(txt, mergedForwardMap);

    if (dpoPairs.length > 0) {
      const maskedPairs = dpoPairs.map((p) => ({
        ...p,
        prompt: maskFreeText(p.prompt),
        rejectedDraft: maskFreeText(p.rejectedDraft),
        chosenVerifiedLoreScriptV5: maskFreeText(p.chosenVerifiedLoreScriptV5),
      }));
      fs.appendFileSync(this.dpoPath, maskedPairs.map((p) => JSON.stringify(p)).join('\n') + '\n', 'utf8');
    }

    if (Object.keys(exported.sidecarByMaskMapId).length > 0) {
      let existingSidecars: Record<string, unknown> = {};
      if (fs.existsSync(this.sidecarPath)) {
        try {
          existingSidecars = SindriCrucible.extractFlatSidecars(
            JSON.parse(fs.readFileSync(this.sidecarPath, 'utf8')),
          );
        } catch {
          existingSidecars = {};
        }
      }
      fs.writeFileSync(
        this.sidecarPath,
        JSON.stringify(
          {
            warning: 'LOCAL-ONLY ENTITY UNMASKING SIDECAR. NEVER COMMIT OR SHARE PUBLICLY.',
            updatedAt: new Date().toISOString(),
            sidecars: { ...existingSidecars, ...exported.sidecarByMaskMapId },
          },
          null,
          2,
        ),
        'utf8',
      );
    }

    fs.writeFileSync(
      this.manifestPath,
      JSON.stringify(
        {
          version: 2,
          license: 'Apache-2.0',
          localOwnerExported: true,
          airGappedLoopbackOnly: true,
          optOutActive: false,
          datasetHash: exported.datasetHash,
          holdoutManifestHash: exported.holdoutManifestHash,
          leakedRealIdCount: exported.leakedRealIdCount,
          skippedHoldoutCount: exported.skippedHoldoutCount,
          quarantinedShadowOrSealCount,
          sieveCensus: census,
          updatedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      'utf8',
    );

    this.stagedSteps = [];
    try {
      if (fs.existsSync(this.stagingPath)) fs.unlinkSync(this.stagingPath);
    } catch {
      // ignore
    }

    this.metrics.flushedTrainRows += cleanRows.length;
    this.metrics.flushedDpoPairs += dpoPairs.length;
    this.metrics.skippedHoldoutCount += exported.skippedHoldoutCount;
    this.savePersistedConfig();

    return {
      ok: true,
      optedOut: false,
      stagedProcessed: stepsToProcess.length,
      trainCount: exported.trainRows.length,
      devCount: exported.devRows.length,
      rejectedCount: exported.rejectedRows.length,
      dpoPairCount: dpoPairs.length,
      skippedHoldoutCount: exported.skippedHoldoutCount,
      quarantinedShadowOrSealCount,
      leakedRealIdCount: exported.leakedRealIdCount,
      datasetHash: exported.datasetHash,
      holdoutManifestHash: exported.holdoutManifestHash,
      census,
      maskedDatasetPath: this.maskedTrainPath,
      dpoDatasetPath: this.dpoPath,
      localSidecarPath: this.sidecarPath,
      manifestPath: this.manifestPath,
    };
  }

  public purge(scope: SindriPurgeScope): { purgedFiles: string[] } {
    const purgedFiles: string[] = [];
    const removeIfExists = (p: string): void => {
      try {
        if (fs.existsSync(p)) {
          fs.unlinkSync(p);
          purgedFiles.push(path.basename(p));
        }
      } catch {
        // ignore
      }
    };

    if (scope === 'staging' || scope === 'all') {
      this.stagedSteps = [];
      removeIfExists(this.stagingPath);
    }
    if (scope === 'sidecars' || scope === 'all') {
      removeIfExists(this.sidecarPath);
    }
    if (scope === 'all') {
      removeIfExists(this.maskedTrainPath);
      removeIfExists(this.dpoPath);
      removeIfExists(this.manifestPath);
      this.pendingPredictions.clear();
    }
    this.savePersistedConfig();
    return { purgedFiles };
  }

  public getSovereigntySnapshot(): {
    optOut: boolean;
    envForcedOptOut: boolean;
    stagedInMemoryCount: number;
    pendingPredictionsCount: number;
    brierScoreMilli: number;
    eceMilli: number;
    calibrationTotalScored: number;
    metrics: SovereigntyWeaningMetrics;
  } {
    this.recomputeSovereigntyRatio();
    const calSnap = this.calibrationTally.getSnapshot();
    return {
      optOut: this.isOptedOut(),
      envForcedOptOut: this.processEnvForcedOptOut,
      stagedInMemoryCount: this.stagedSteps.length,
      pendingPredictionsCount: this.pendingPredictions.size,
      brierScoreMilli: calSnap.brierMilli,
      eceMilli: calSnap.eceMilli,
      calibrationTotalScored: calSnap.totalSamples,
      metrics: { ...this.metrics },
    };
  }
}
