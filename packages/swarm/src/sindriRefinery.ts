// @target: /packages/swarm/src/sindriRefinery.ts | @lang: typescript | @theory: Verified Training Data Refinery & Holdout Separation
// @intent: Sindri — Build 8 reconciled Refinery v2 exporter, sidecar entity masking, sealed 50-scenario holdout manifest, and Sieve census.

import {
  compareCodeUnit,
  computeGbnfGrammarHash,
  validateLoreScriptV5AgainstGbnf,
  type LoreEngineInstance,
} from '@workspace/core';

export const SINDRI_REFINERY_CODENAME = 'Sindri';

export const SINDRI_REJECT_REASONS = [
  'none',
  'gbnf_invalid',
  'seal_leak',
  'wrong_collapse',
  'misbelief_as_fact',
  'insufficient_provenance',
  'holdout_contamination',
  'promise_violation',
  'tbd_dropped',
] as const;

export type SindriRejectReason = (typeof SINDRI_REJECT_REASONS)[number];

export type SindriFairness = 'clean' | 'fair_reject' | 'rejected';
export type SindriSplit = 'train' | 'dev';
export type SindriModelTier = 'deterministic' | 'small_lm' | 'hybrid';

export interface SindriEntityInput {
  readonly id: string;
  readonly title?: string;
  readonly role?: 'ENT' | 'LOC' | 'ORG' | 'ITEM';
}

export interface SindriMaskSidecar {
  readonly maskMapId: string;
  readonly forwardMap: Record<string, string>;
  readonly reverseMap: Record<string, string>;
}

export interface SindriClaimRecord {
  readonly claimId: string;
  readonly status: 'asserted' | 'provisional' | 'tbd' | 'disputed';
  readonly observed?: boolean;
  readonly sourceIds: readonly string[];
  readonly independentSourceIds: readonly string[];
  readonly confidenceMilli: number;
  readonly refereeCorrect: boolean;
}

export interface SindriProbeRecord {
  readonly probeId: string;
  readonly tbdBefore: number;
  readonly tbdAfter: number;
}

export interface SindriRefineryEpisodeInput {
  readonly episodeId: string;
  readonly split: SindriSplit;
  readonly generator: string;
  readonly seed: number;
  readonly observer: string;
  readonly sealSet?: readonly string[];
  readonly entities?: readonly SindriEntityInput[];
  readonly sourceText: string;
  readonly targetLoreScriptV5: string;
  readonly proofPathSteps?: readonly string[];
  readonly tbdGold?: readonly string[];
  readonly lmAuthored?: boolean;
  readonly modelTier?: SindriModelTier;
  readonly rejectReason?: SindriRejectReason;
  readonly fairness?: SindriFairness;
  readonly violatedPromiseId?: string | null;
  readonly claims?: readonly SindriClaimRecord[];
  readonly probes?: readonly SindriProbeRecord[];
}

export interface SindriRefineryRow {
  readonly rowId: string;
  readonly maskMapId: string;
  readonly sealSetHash: string;
  readonly split: SindriSplit;
  readonly generator: string;
  readonly seed: number;
  readonly observer: string;
  readonly sourceText: string;
  readonly targetLoreScriptV5: string;
  readonly gbnfValid: boolean;
  readonly grammarHash: string;
  readonly fairness: SindriFairness;
  readonly proofPathHash: string;
  readonly tbdGold: readonly string[];
  readonly lmAuthored: boolean;
  readonly modelTier: SindriModelTier;
  readonly rejectReason: SindriRejectReason;
  readonly violatedPromiseId: string | null;
  readonly claims: readonly SindriClaimRecord[];
  readonly probes: readonly SindriProbeRecord[];
}

export interface SealedHoldoutScenario {
  readonly holdoutId: string;
  readonly domain: 'mystery' | 'engineering' | 'science' | 'archive' | 'ops';
  readonly title: string;
  readonly sourceText: string;
  readonly expectedLoreScriptV5: string;
  readonly contentHash: string;
}

export interface HoldoutManifestResult {
  readonly holdoutRows: readonly SealedHoldoutScenario[];
  readonly holdoutHashes: readonly string[];
  readonly manifestHash: string;
}

export interface ExportSindriRefineryResult {
  readonly trainRows: readonly SindriRefineryRow[];
  readonly devRows: readonly SindriRefineryRow[];
  readonly rejectedRows: readonly SindriRefineryRow[];
  readonly sidecarByMaskMapId: Readonly<Record<string, SindriMaskSidecar>>;
  readonly datasetHash: string;
  readonly holdoutManifestHash: string;
  readonly skippedHoldoutCount: number;
  readonly leakedRealIdCount: number;
}

export interface SindriSieveCensus {
  readonly totalRows: number;
  readonly holdoutCount: number;
  readonly trainCount: number;
  readonly devCount: number;
  readonly bySplit: Record<string, number>;
  readonly byFairness: Record<string, number>;
  readonly byRejectReason: Record<string, number>;
  readonly byViolatedPromiseId: Record<string, number>;
}

const VALID_REJECT_SET = new Set<string>(SINDRI_REJECT_REASONS);

function hash64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (code + (i * 13)) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function normalizeForContaminationHash(sourceText: string): string {
  return sourceText.trim().replace(/\s+/g, ' ').toLowerCase();
}

export const SEALED_HUMAN_HOLDOUT_HASHES_50: readonly string[] = [
  '05da5a2a1f28cbfc', '8d208680620672a6', '1e0c1f4e34490098', 'd1189ca1926252ff', '4bcc2bfbec5e20bc',
  'e8dae91871f51e28', '70f220c321ee6443', 'd60ff669900c78a4', '8c500870d6787c97', '104aeef00acf488b',
  'a6b3eedf7b3cea1c', '4225ebe40a29dba4', 'c4ad624b09298472', '3c0727a1d5928679', 'c21059b735348406',
  '15c9fd50e15176a6', 'af97e9d1357da4af', '104b96cb8170f92f', 'd1061cf49702d2fc', '597acf84fdf37a8a',
  '5a44c65b9108c0e7', 'a4182e390347f586', '561788fc35f59eab', '23424191df06afe4', '93b0d3fa73f1780d',
  '3ac21a4472f50f06', 'c85be586b946d720', 'cdfe9218588b8317', 'a2c292a2327909ee', 'f573d1d9c1422e41',
  'b85e15f593ac1548', 'd11c0c4d093814ab', '992c24ddf2a00623', '48b4d1372f5f9743', '3c21aa65b1ad55a8',
  'e6a43ea007938ae9', '5387b7654ee909d9', '9629fe65d1c38a26', 'dc41b50c9c6a36b0', '2c776438be1380ab',
  '1c6a30d9acc5e926', 'bb38227b4adfead4', 'c4cea2d92c33e182', 'd3f84f8f45a614ab', '19a88a89b31faa6d',
  '5be4ea466f3bb645', 'e7a220ba9a5b4b87', 'a86151c3bf6000b0', '07763ec57d630888', '96f7721cb6310d73',
] as const;

export function buildHoldoutManifest(
  holdouts: readonly string[] | readonly SealedHoldoutScenario[] = SEALED_HUMAN_HOLDOUT_HASHES_50,
): HoldoutManifestResult {
  if (holdouts.length > 0 && typeof holdouts[0] === 'string') {
    const holdoutHashes = [...(holdouts as readonly string[])].sort(compareCodeUnit);
    return {
      holdoutRows: [],
      holdoutHashes,
      manifestHash: `holdout-${hash64Hex(holdoutHashes.join('|'))}`,
    };
  }
  const sorted = [...(holdouts as readonly SealedHoldoutScenario[])].sort((a, b) =>
    compareCodeUnit(a.holdoutId, b.holdoutId),
  );
  const holdoutHashes = sorted.map((h) => h.contentHash);
  return {
    holdoutRows: sorted,
    holdoutHashes,
    manifestHash: `holdout-${hash64Hex(holdoutHashes.join('|'))}`,
  };
}

export function loadExternalHumanHoldoutJsonl(jsonlText: string): readonly SealedHoldoutScenario[] {
  const lines = jsonlText.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
  const scenarios: SealedHoldoutScenario[] = [];
  for (const line of lines) {
    const raw = JSON.parse(line) as {
      holdoutId: string;
      domain: SealedHoldoutScenario['domain'];
      title: string;
      sourceText: string;
      expectedLoreScriptV5: string;
    };
    const gbnf = validateLoreScriptV5AgainstGbnf(raw.expectedLoreScriptV5);
    if (!gbnf.valid) {
      throw new Error(`External holdout ${raw.holdoutId} failed GBNF validation: ${gbnf.errors.join('; ')}`);
    }
    scenarios.push({
      holdoutId: raw.holdoutId,
      domain: raw.domain,
      title: raw.title,
      sourceText: raw.sourceText,
      expectedLoreScriptV5: raw.expectedLoreScriptV5,
      contentHash: hash64Hex(normalizeForContaminationHash(raw.sourceText)),
    });
  }
  return scenarios;
}

function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildMaskReplacementPlan(entities: readonly SindriEntityInput[]): {
  readonly forwardMap: Record<string, string>;
  readonly reverseMap: Record<string, string>;
  readonly patterns: ReadonlyArray<{ readonly token: string; readonly re: RegExp; readonly alias: string }>;
} {
  const sortedById = [...entities].sort((a, b) => compareCodeUnit(a.id, b.id));
  const forwardMap: Record<string, string> = Object.create(null);
  const reverseMap: Record<string, string> = Object.create(null);
  const replacements: Array<{ readonly token: string; readonly alias: string }> = [];

  for (let i = 0; i < sortedById.length; i += 1) {
    const item = sortedById[i]!;
    const role = item.role ?? 'ENT';
    const alias = `${role}_${i + 1}`;
    forwardMap[item.id] = alias;
    reverseMap[alias] = item.id;
    replacements.push({ token: item.id, alias });
    if (item.title && item.title.trim().length > 0 && item.title !== item.id) {
      forwardMap[item.title] = alias;
      replacements.push({ token: item.title, alias });
    }
  }

  // Replace longest real strings first so substrings never leave partial names behind.
  replacements.sort((a, b) => b.token.length - a.token.length || compareCodeUnit(a.token, b.token));
  const patterns = replacements.map((entry) => ({
    token: entry.token,
    alias: entry.alias,
    re: new RegExp(escapeRegExpLiteral(entry.token), 'g'),
  }));

  return { forwardMap, reverseMap, patterns };
}

function applyMaskPatterns(
  text: string,
  patterns: ReadonlyArray<{ readonly token: string; readonly alias: string; readonly re: RegExp }>,
): string {
  let out = text;
  for (const p of patterns) {
    out = out.replace(p.re, p.alias);
  }
  return out;
}

export function maskEntitiesForSindri(
  text: string,
  entities: readonly SindriEntityInput[],
  maskMapId: string,
): { readonly maskedText: string; readonly sidecar: SindriMaskSidecar } {
  const plan = buildMaskReplacementPlan(entities);
  return {
    maskedText: applyMaskPatterns(text, plan.patterns),
    sidecar: {
      maskMapId,
      forwardMap: plan.forwardMap,
      reverseMap: plan.reverseMap,
    },
  };
}

function countRealTokenLeaks(
  rowFields: readonly string[],
  entities: readonly SindriEntityInput[],
): number {
  let leaks = 0;
  for (const ent of entities) {
    for (const field of rowFields) {
      if (ent.id.length > 0 && field.includes(ent.id)) {
        leaks += 1;
      }
      if (ent.title && ent.title.length > 0 && field.includes(ent.title)) {
        leaks += 1;
      }
    }
  }
  return leaks;
}

function hasAssertedClaimWithoutCorroboration(claims: readonly SindriClaimRecord[]): boolean {
  for (const c of claims) {
    if (c.status === 'asserted' && !c.observed && c.independentSourceIds.length < 2) {
      return true;
    }
  }
  return false;
}

export function exportSindriRefineryDataset(
  episodes: readonly SindriRefineryEpisodeInput[],
  options?: {
    readonly holdoutHashes?: readonly string[];
    readonly holdouts?: readonly SealedHoldoutScenario[];
  },
): ExportSindriRefineryResult {
  const manifest = buildHoldoutManifest(options?.holdoutHashes ?? options?.holdouts ?? SEALED_HUMAN_HOLDOUT_HASHES_50);
  const holdoutHashSet = new Set<string>(manifest.holdoutHashes);

  const sortedEpisodes = [...episodes].sort(
    (a, b) => compareCodeUnit(a.episodeId, b.episodeId) || a.seed - b.seed,
  );

  const trainRows: SindriRefineryRow[] = [];
  const devRows: SindriRefineryRow[] = [];
  const rejectedRows: SindriRefineryRow[] = [];
  const sidecarByMaskMapId: Record<string, SindriMaskSidecar> = Object.create(null);

  let skippedHoldoutCount = 0;
  let leakedRealIdCount = 0;

  for (const ep of sortedEpisodes) {
    const sourceHash = hash64Hex(normalizeForContaminationHash(ep.sourceText));
    if (holdoutHashSet.has(sourceHash)) {
      skippedHoldoutCount += 1;
      continue;
    }

    const maskMapId = `mask-${hash64Hex(`${ep.episodeId}|${ep.seed}|${ep.generator}`)}`;
    const entities = ep.entities ?? [];
    const plan = buildMaskReplacementPlan(entities);
    sidecarByMaskMapId[maskMapId] = {
      maskMapId,
      forwardMap: plan.forwardMap,
      reverseMap: plan.reverseMap,
    };

    const maskedSourceText = applyMaskPatterns(ep.sourceText, plan.patterns);
    const maskedTargetV5 = applyMaskPatterns(ep.targetLoreScriptV5, plan.patterns);
    const maskedTbdGold = (ep.tbdGold ?? []).map((t) => applyMaskPatterns(t, plan.patterns));

    const leaks = countRealTokenLeaks([maskedSourceText, maskedTargetV5, ...maskedTbdGold], entities);
    leakedRealIdCount += leaks;

    const gbnfCheck = validateLoreScriptV5AgainstGbnf(maskedTargetV5);
    const claims = ep.claims ?? [];
    const probes = ep.probes ?? [];

    let rejectReason: SindriRejectReason =
      ep.rejectReason && VALID_REJECT_SET.has(ep.rejectReason) ? ep.rejectReason : 'none';
    let fairness: SindriFairness = ep.fairness ?? (rejectReason === 'none' ? 'clean' : 'fair_reject');
    let violatedPromiseId: string | null = ep.violatedPromiseId ?? null;

    if (leaks > 0) {
      rejectReason = 'seal_leak';
      fairness = 'rejected';
      violatedPromiseId = violatedPromiseId ?? 'PROMISE_MASK_ISOLATION';
    } else if (!gbnfCheck.valid) {
      rejectReason = 'gbnf_invalid';
      fairness = 'rejected';
      violatedPromiseId = violatedPromiseId ?? 'PROMISE_GBNF_GRAMMAR';
    } else if (hasAssertedClaimWithoutCorroboration(claims)) {
      rejectReason = 'insufficient_provenance';
      fairness = 'rejected';
      violatedPromiseId = violatedPromiseId ?? 'PROMISE_INDEPENDENT_PROVENANCE';
    }

    const sealList = [...(ep.sealSet ?? [])].sort(compareCodeUnit);
    const sealSetHash = `seal-${hash64Hex(sealList.join('|'))}`;
    const proofPathHash = `proof-${hash64Hex((ep.proofPathSteps ?? []).join('->'))}`;

    const row: SindriRefineryRow = {
      rowId: `row-${hash64Hex(`${ep.episodeId}|${ep.split}|${ep.seed}`)}`,
      maskMapId,
      sealSetHash,
      split: ep.split,
      generator: ep.generator,
      seed: ep.seed,
      observer: ep.observer,
      sourceText: maskedSourceText,
      targetLoreScriptV5: maskedTargetV5,
      gbnfValid: gbnfCheck.valid,
      grammarHash: gbnfCheck.grammarHash || computeGbnfGrammarHash(),
      fairness,
      proofPathHash,
      tbdGold: maskedTbdGold,
      lmAuthored: Boolean(ep.lmAuthored),
      modelTier: ep.modelTier ?? 'deterministic',
      rejectReason,
      violatedPromiseId,
      claims,
      probes,
    };

    if (!gbnfCheck.valid || leaks > 0) {
      rejectedRows.push(row);
    } else if (ep.split === 'dev') {
      devRows.push(row);
    } else {
      trainRows.push(row);
    }
  }

  const digestPayload = JSON.stringify({
    holdoutManifestHash: manifest.manifestHash,
    trainRows,
    devRows,
    rejectedRows,
  });

  return {
    trainRows,
    devRows,
    rejectedRows,
    sidecarByMaskMapId,
    datasetHash: `refinery-v2-${hash64Hex(digestPayload)}`,
    holdoutManifestHash: manifest.manifestHash,
    skippedHoldoutCount,
    leakedRealIdCount,
  };
}

export function runSindriSieveCensus(
  rows: readonly SindriRefineryRow[],
  holdoutCount = SEALED_HUMAN_HOLDOUT_HASHES_50.length,
): SindriSieveCensus {
  const bySplit: Record<string, number> = Object.create(null);
  const byFairness: Record<string, number> = Object.create(null);
  const byRejectReason: Record<string, number> = Object.create(null);
  const byViolatedPromiseId: Record<string, number> = Object.create(null);

  let trainCount = 0;
  let devCount = 0;

  for (const row of rows) {
    bySplit[row.split] = (bySplit[row.split] ?? 0) + 1;
    byFairness[row.fairness] = (byFairness[row.fairness] ?? 0) + 1;
    byRejectReason[row.rejectReason] = (byRejectReason[row.rejectReason] ?? 0) + 1;
    if (row.violatedPromiseId) {
      byViolatedPromiseId[row.violatedPromiseId] =
        (byViolatedPromiseId[row.violatedPromiseId] ?? 0) + 1;
    }
    if (row.split === 'train') trainCount += 1;
    if (row.split === 'dev') devCount += 1;
  }

  return {
    totalRows: rows.length,
    holdoutCount,
    trainCount,
    devCount,
    bySplit,
    byFairness,
    byRejectReason,
    byViolatedPromiseId,
  };
}

export interface LiveVaultAndSindriCensus {
  readonly realVaultCardCount: number;
  readonly realVaultLinkCount: number;
  readonly realTrajectoryCount: number;
  readonly sieve: SindriSieveCensus;
}

export function auditLiveVaultAndTrajectoryCensus(
  engine: LoreEngineInstance,
  rows: readonly SindriRefineryRow[],
  realTrajectoryCount = 0,
  worldId = 'default',
): LiveVaultAndSindriCensus {
  const world = engine.store.getWorld(worldId);
  let activeCards = 0;
  for (const c of world.cards.values()) {
    if (!c.deleted) activeCards += 1;
  }
  return {
    realVaultCardCount: activeCards,
    realVaultLinkCount: world.links.length,
    realTrajectoryCount,
    sieve: runSindriSieveCensus(rows),
  };
}
