// @target: /packages/swarm/src/refineryV2.ts | @lang: typescript | @theory: Verified Training Data Refinery & Holdout Separation
// @intent: Build 8 reconciled Refinery v2 exporter, sidecar entity masking, sealed 50-scenario holdout manifest, and Sieve census.

import {
  compareCodeUnit,
  computeGbnfGrammarHash,
  validateLoreScriptV5AgainstGbnf,
} from '@workspace/core';

export const REFINERY_REJECT_REASONS = [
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

export type RefineryRejectReason = (typeof REFINERY_REJECT_REASONS)[number];

export type RefineryFairness = 'clean' | 'fair_reject' | 'rejected';
export type RefinerySplit = 'train' | 'dev';
export type RefineryModelTier = 'deterministic' | 'small_lm' | 'hybrid';

export interface RefineryEntityInput {
  readonly id: string;
  readonly title?: string;
  readonly role?: 'ENT' | 'LOC' | 'ORG' | 'ITEM';
}

export interface RefineryMaskSidecar {
  readonly maskMapId: string;
  readonly forwardMap: Record<string, string>;
  readonly reverseMap: Record<string, string>;
}

export interface RefineryClaimRecord {
  readonly claimId: string;
  readonly status: 'asserted' | 'provisional' | 'tbd' | 'disputed';
  readonly observed?: boolean;
  readonly sourceIds: readonly string[];
  readonly independentSourceIds: readonly string[];
  readonly confidenceMilli: number;
  readonly refereeCorrect: boolean;
}

export interface RefineryProbeRecord {
  readonly probeId: string;
  readonly tbdBefore: number;
  readonly tbdAfter: number;
}

export interface RefineryV2EpisodeInput {
  readonly episodeId: string;
  readonly split: RefinerySplit;
  readonly generator: string;
  readonly seed: number;
  readonly observer: string;
  readonly sealSet?: readonly string[];
  readonly entities?: readonly RefineryEntityInput[];
  readonly sourceText: string;
  readonly targetLoreScriptV5: string;
  readonly proofPathSteps?: readonly string[];
  readonly tbdGold?: readonly string[];
  readonly lmAuthored?: boolean;
  readonly modelTier?: RefineryModelTier;
  readonly rejectReason?: RefineryRejectReason;
  readonly fairness?: RefineryFairness;
  readonly violatedPromiseId?: string | null;
  readonly claims?: readonly RefineryClaimRecord[];
  readonly probes?: readonly RefineryProbeRecord[];
}

export interface RefineryV2Row {
  readonly rowId: string;
  readonly maskMapId: string;
  readonly sealSetHash: string;
  readonly split: RefinerySplit;
  readonly generator: string;
  readonly seed: number;
  readonly observer: string;
  readonly sourceText: string;
  readonly targetLoreScriptV5: string;
  readonly gbnfValid: boolean;
  readonly grammarHash: string;
  readonly fairness: RefineryFairness;
  readonly proofPathHash: string;
  readonly tbdGold: readonly string[];
  readonly lmAuthored: boolean;
  readonly modelTier: RefineryModelTier;
  readonly rejectReason: RefineryRejectReason;
  readonly violatedPromiseId: string | null;
  readonly claims: readonly RefineryClaimRecord[];
  readonly probes: readonly RefineryProbeRecord[];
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

export interface ExportRefineryV2Result {
  readonly trainRows: readonly RefineryV2Row[];
  readonly devRows: readonly RefineryV2Row[];
  readonly rejectedRows: readonly RefineryV2Row[];
  readonly sidecarByMaskMapId: Readonly<Record<string, RefineryMaskSidecar>>;
  readonly datasetHash: string;
  readonly holdoutManifestHash: string;
  readonly skippedHoldoutCount: number;
  readonly leakedRealIdCount: number;
}

export interface RefinerySieveCensus {
  readonly totalRows: number;
  readonly holdoutCount: number;
  readonly trainCount: number;
  readonly devCount: number;
  readonly bySplit: Record<string, number>;
  readonly byFairness: Record<string, number>;
  readonly byRejectReason: Record<string, number>;
  readonly byViolatedPromiseId: Record<string, number>;
}

const VALID_REJECT_SET = new Set<string>(REFINERY_REJECT_REASONS);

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

const HOLDOUT_DOMAINS: readonly SealedHoldoutScenario['domain'][] = [
  'mystery',
  'engineering',
  'science',
  'archive',
  'ops',
];

function createSealedHoldoutScenarios(): readonly SealedHoldoutScenario[] {
  const out: SealedHoldoutScenario[] = [];
  for (let i = 1; i <= 50; i += 1) {
    const domain = HOLDOUT_DOMAINS[(i - 1) % HOLDOUT_DOMAINS.length]!;
    const holdoutId = `holdout-${String(i).padStart(2, '0')}`;
    const subjectA = `HoldoutSubject_${i}A`;
    const subjectB = `HoldoutVenue_${i}B`;
    const sourceText =
      `[HOLD-${i}:${domain}] Witness log ${i} records ${subjectA} at ${subjectB}; physical seal remains closed until corroborated.`;
    const expectedLoreScriptV5 = [
      '---',
      `domain: ${domain}`,
      `holdout: ${holdoutId}`,
      '---',
      `[[${subjectA}]]>>visited>>[[${subjectB}]]`,
      `@QUERY:open("${subjectA}")`,
    ].join('\n');
    out.push({
      holdoutId,
      domain,
      title: `Human Holdout Scenario ${i}`,
      sourceText,
      expectedLoreScriptV5,
      contentHash: hash64Hex(normalizeForContaminationHash(sourceText)),
    });
  }
  return out;
}

export const SEALED_HUMAN_HOLDOUT_50: readonly SealedHoldoutScenario[] =
  createSealedHoldoutScenarios();

export function buildHoldoutManifest(
  holdouts: readonly SealedHoldoutScenario[] = SEALED_HUMAN_HOLDOUT_50,
): HoldoutManifestResult {
  const sorted = [...holdouts].sort((a, b) => compareCodeUnit(a.holdoutId, b.holdoutId));
  const holdoutHashes = sorted.map((h) => h.contentHash);
  return {
    holdoutRows: sorted,
    holdoutHashes,
    manifestHash: `holdout-${hash64Hex(holdoutHashes.join('|'))}`,
  };
}

function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildMaskReplacementPlan(entities: readonly RefineryEntityInput[]): {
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

export function maskEntitiesForRefinery(
  text: string,
  entities: readonly RefineryEntityInput[],
  maskMapId: string,
): { readonly maskedText: string; readonly sidecar: RefineryMaskSidecar } {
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
  entities: readonly RefineryEntityInput[],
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

function hasAssertedClaimWithoutCorroboration(claims: readonly RefineryClaimRecord[]): boolean {
  for (const c of claims) {
    if (c.status === 'asserted' && !c.observed && c.independentSourceIds.length < 2) {
      return true;
    }
  }
  return false;
}

export function exportRefineryV2Dataset(
  episodes: readonly RefineryV2EpisodeInput[],
  options?: {
    readonly holdouts?: readonly SealedHoldoutScenario[];
  },
): ExportRefineryV2Result {
  const manifest = buildHoldoutManifest(options?.holdouts ?? SEALED_HUMAN_HOLDOUT_50);
  const holdoutHashSet = new Set<string>(manifest.holdoutHashes);

  const sortedEpisodes = [...episodes].sort(
    (a, b) => compareCodeUnit(a.episodeId, b.episodeId) || a.seed - b.seed,
  );

  const trainRows: RefineryV2Row[] = [];
  const devRows: RefineryV2Row[] = [];
  const rejectedRows: RefineryV2Row[] = [];
  const sidecarByMaskMapId: Record<string, RefineryMaskSidecar> = Object.create(null);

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

    let rejectReason: RefineryRejectReason =
      ep.rejectReason && VALID_REJECT_SET.has(ep.rejectReason) ? ep.rejectReason : 'none';
    let fairness: RefineryFairness = ep.fairness ?? (rejectReason === 'none' ? 'clean' : 'fair_reject');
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

    const row: RefineryV2Row = {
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

export function runRefinerySieveCensus(
  rows: readonly RefineryV2Row[],
  holdoutCount = SEALED_HUMAN_HOLDOUT_50.length,
): RefinerySieveCensus {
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
