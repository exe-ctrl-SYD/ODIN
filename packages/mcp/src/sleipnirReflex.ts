// @target: /packages/mcp/src/sleipnirReflex.ts | @lang: typescript | @theory: Zero-LLM Symbolic Reflex Compilation (Template Mining + Forseti NCD + Bifröst Optics + Slime-Mold)
// @intent: Sleipnir — Compile verified non-sealed canon into reusable Ear/Mouth bidirectional templates gated by Kolmogorov compression savings and [BIAS/TIR] echo-chamber checks so recurring patterns run on CPU with zero LLM tokens.

import fs from 'node:fs';
import path from 'node:path';
import {
  checkTemplateSeamConsistencyAc3,
  compareCodeUnit,
  evaluateOpticalRefraction,
  mineCodeTemplates,
  mineProseTemplates,
  parseWithBidirectionalTemplate,
  realizeWithBidirectionalTemplate,
  runSlimeMoldTemplateSelection,
  scoreTemplateCompressionSavings,
  type BidirectionalTemplateRule,
  type CodeTemplateSnippetInput,
  type CoreCardRecord,
  type CoreLinkRecord,
  type LoreEngineInstance,
  type ObserverRole,
  type SlimeMoldTemplateOutcome,
  type TemplateSeamCheckResult,
} from '@workspace/core';

export const SLEIPNIR_CODENAME = 'Sleipnir';

const ROOT_ANCHOR_ID = 'ODIN-RUNE-ROOT-FE-SYD';
const REFLEX_SIDECAR_FILENAME = 'odin-reflex-templates.json';

export interface SleipnirRuleEntry {
  readonly rule: BidirectionalTemplateRule;
  readonly compressionSavingsMilli: number;
  readonly netSavingsBytes: number;
  readonly hits: number;
  readonly misses: number;
  readonly tirVerified: boolean;
}

export interface SleipnirMiningReport {
  readonly minedCandidates: number;
  readonly acceptedByNcd: number;
  readonly rejectedByNcd: number;
  readonly rejectedByTir: number;
  readonly prunedBySlimeMold: number;
  readonly activeRuleCount: number;
  readonly avgCompressionSavingsMilli: number;
  readonly rules: readonly SleipnirRuleEntry[];
}

export type SleipnirEarResult =
  | {
      readonly matched: true;
      readonly ruleId: string;
      readonly modality: 'prose' | 'code';
      readonly pattern: string;
      readonly bindings: Record<string, string>;
      readonly tokensSavedEstimate: number;
    }
  | {
      readonly matched: false;
      readonly checkedRules: number;
    };

export type SleipnirMouthResult =
  | {
      readonly ok: true;
      readonly ruleId: string;
      readonly text: string;
      readonly tokensSavedEstimate: number;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly missingSlots?: readonly string[];
    };

export function isSleipnirEarMatch(
  res: SleipnirEarResult,
): res is Extract<SleipnirEarResult, { matched: true }> {
  return res.matched === true;
}

export function isSleipnirMouthFailure(
  res: SleipnirMouthResult,
): res is Extract<SleipnirMouthResult, { ok: false }> {
  return res.ok === false;
}

export interface SleipnirWeaningMetrics {
  readonly activeRuleCount: number;
  readonly reflexParseHits: number;
  readonly reflexRealizeHits: number;
  readonly reflexMisses: number;
  readonly estimatedLlmTokensSaved: number;
  readonly avgCompressionSavingsMilli: number;
  readonly lastMiningReport: Omit<SleipnirMiningReport, 'rules'> | null;
}

export interface SleipnirReflexRegistry {
  mineFromWorld(
    engine: LoreEngineInstance,
    worldId: string,
    observer: string,
    role: ObserverRole,
    codeSnippets?: readonly CodeTemplateSnippetInput[],
  ): SleipnirMiningReport;
  matchEar(inputText: string): SleipnirEarResult;
  realizeMouth(ruleId: string, bindings: Readonly<Record<string, string>>): SleipnirMouthResult;
  checkSeams(
    stages: readonly (readonly BidirectionalTemplateRule[])[],
    initialFacts?: readonly string[],
  ): TemplateSeamCheckResult;
  getEntries(): readonly SleipnirRuleEntry[];
  getMetrics(): SleipnirWeaningMetrics;
  rebindWorkspaceDir(nextWorkspaceDir: string): void;
}

interface PersistedReflexFile {
  version: 1;
  entries: SleipnirRuleEntry[];
  reflexParseHits: number;
  reflexRealizeHits: number;
  reflexMisses: number;
  estimatedLlmTokensSaved: number;
  lastMiningReport: Omit<SleipnirMiningReport, 'rules'> | null;
}

function isOpenNonSecretCard(card: CoreCardRecord): boolean {
  if (!card || card.deleted || card.nuid === ROOT_ANCHOR_ID) return false;
  const bState = card.boundary?.state ?? 'open';
  const clearance = card.boundary?.clearance ?? 'public';
  if (
    bState === 'sealed' ||
    bState === 'isolated' ||
    clearance === 'author-only' ||
    clearance === 'hidden'
  ) {
    return false;
  }
  return !(card.tags ?? []).some((t) => String(t).trim().toLowerCase() === 'cold-storage');
}

function isModelOriginOnly(cards: readonly CoreCardRecord[]): boolean {
  if (cards.length === 0) return false;
  for (const c of cards) {
    const tier = String(c.fields?.source_tier ?? '').trim().toLowerCase();
    if (tier !== 'model') return false;
  }
  return true;
}

function buildRuleCorpus(
  rule: BidirectionalTemplateRule,
  openCardByNuid: ReadonlyMap<string, CoreCardRecord>,
  openCards: readonly CoreCardRecord[],
  openLinks: readonly CoreLinkRecord[],
  codeSnippets: readonly CodeTemplateSnippetInput[],
): { texts: string[]; cards: CoreCardRecord[] } {
  const texts: string[] = [];
  const cards: CoreCardRecord[] = [];

  if (rule.modality === 'code') {
    const inType = rule.slots.find((s) => s.name === 'IN_TYPE')?.allowedTypes?.[0];
    const outType = rule.slots.find((s) => s.name === 'OUT_TYPE')?.allowedTypes?.[0];
    for (const sn of codeSnippets) {
      if (!sn.astPassed) continue;
      if (inType && !sn.code.includes(inType)) continue;
      if (outType && !sn.code.includes(outType)) continue;
      texts.push(sn.code.trim());
      if (texts.length >= 32) break;
    }
    return { texts, cards };
  }

  if (rule.id.startsWith('tpl:prose:rel:')) {
    const parts = rule.id.split(':');
    const srcSig = (parts[3] ?? '').toUpperCase();
    const relKey = (parts[4] ?? '').toLowerCase();
    const tgtSig = (parts[5] ?? '').toUpperCase();
    const relPhrase = relKey.replace(/_/g, ' ');
    for (const link of openLinks) {
      if (link.isSecret) continue;
      const src = openCardByNuid.get(link.sourceNuid);
      const tgt = openCardByNuid.get(link.targetNuid);
      if (!src || !tgt) continue;
      const lRel = String(link.relationshipType ?? '').trim().toLowerCase().replace(/\s+/g, '_');
      if (lRel !== relKey) continue;
      if (String(src.sig || 'CPT').trim().toUpperCase() !== srcSig) continue;
      if (String(tgt.sig || 'CPT').trim().toUpperCase() !== tgtSig) continue;
      texts.push(`${src.title} ${relPhrase} ${tgt.title}.`);
      cards.push(src, tgt);
      if (texts.length >= 32) break;
    }
    return { texts, cards };
  }

  if (rule.id.startsWith('tpl:prose:prop:')) {
    const parts = rule.id.split(':');
    const sig = (parts[3] ?? '').toUpperCase();
    const attrKey = parts.slice(4).join(':').toLowerCase();
    const label = attrKey.replace(/_/g, ' ');
    for (const c of openCards) {
      if (String(c.sig || 'CPT').trim().toUpperCase() !== sig) continue;
      const val = c.fields?.[attrKey];
      if (typeof val !== 'string' || !val.trim() || val.includes('[TBD')) continue;
      texts.push(`${c.title} is a ${sig} with ${label} ${val.trim()}.`);
      cards.push(c);
      if (texts.length >= 32) break;
    }
    return { texts, cards };
  }

  return { texts, cards };
}

function estimateTokensSaved(text: string): number {
  return Math.max(12, Math.ceil(String(text ?? '').length / 4) + 12);
}

export function createSleipnirReflexRegistry(options: {
  workspaceDir: string;
  readOnly?: boolean;
  maxRules?: number;
}): SleipnirReflexRegistry {
  let workspaceDir = path.resolve(options.workspaceDir);
  const readOnly = Boolean(options.readOnly);
  const maxRules = Math.max(4, Math.min(256, Math.trunc(options.maxRules ?? 64)));

  let entries: SleipnirRuleEntry[] = [];
  let reflexParseHits = 0;
  let reflexRealizeHits = 0;
  let reflexMisses = 0;
  let estimatedLlmTokensSaved = 0;
  let lastMiningReport: Omit<SleipnirMiningReport, 'rules'> | null = null;
  let pendingOutcomes: SlimeMoldTemplateOutcome[] = [];

  const filePath = (): string => path.join(workspaceDir, REFLEX_SIDECAR_FILENAME);

  const load = (): void => {
    entries = [];
    reflexParseHits = 0;
    reflexRealizeHits = 0;
    reflexMisses = 0;
    estimatedLlmTokensSaved = 0;
    lastMiningReport = null;
    pendingOutcomes = [];
    try {
      const p = filePath();
      if (!fs.existsSync(p)) return;
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8')) as Partial<PersistedReflexFile>;
      if (parsed && Array.isArray(parsed.entries)) {
        entries = parsed.entries.filter((e): e is SleipnirRuleEntry => Boolean(e?.rule?.id && e?.rule?.pattern));
      }
      if (typeof parsed.reflexParseHits === 'number') reflexParseHits = parsed.reflexParseHits;
      if (typeof parsed.reflexRealizeHits === 'number') reflexRealizeHits = parsed.reflexRealizeHits;
      if (typeof parsed.reflexMisses === 'number') reflexMisses = parsed.reflexMisses;
      if (typeof parsed.estimatedLlmTokensSaved === 'number') estimatedLlmTokensSaved = parsed.estimatedLlmTokensSaved;
      if (parsed.lastMiningReport && typeof parsed.lastMiningReport === 'object') {
        lastMiningReport = parsed.lastMiningReport;
      }
    } catch {
      // ignore corrupt sidecar
    }
  };

  const save = (): void => {
    if (readOnly) return;
    try {
      fs.mkdirSync(workspaceDir, { recursive: true });
      const payload: PersistedReflexFile = {
        version: 1,
        entries,
        reflexParseHits,
        reflexRealizeHits,
        reflexMisses,
        estimatedLlmTokensSaved,
        lastMiningReport,
      };
      fs.writeFileSync(filePath(), JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // non-fatal sidecar persistence failure
    }
  };

  const computeAvgSavings = (): number => {
    if (entries.length === 0) return 0;
    let total = 0;
    for (const e of entries) total += e.compressionSavingsMilli;
    return Math.round(total / entries.length);
  };

  load();

  return {
    rebindWorkspaceDir(nextWorkspaceDir: string): void {
      workspaceDir = path.resolve(nextWorkspaceDir);
      load();
    },

    mineFromWorld(
      engine: LoreEngineInstance,
      worldId: string,
      observer: string,
      role: ObserverRole,
      codeSnippets: readonly CodeTemplateSnippetInput[] = [],
    ): SleipnirMiningReport {
      const world = engine.store.getWorld(worldId);
      // Heimdall Gate: strictly open, non-sealed, non-isolated, non-hidden cards (even for creator).
      const openCards = engine.queries.card
        .list({ worldId, observer, role, actingForCreator: role === 'creator' })
        .filter(isOpenNonSecretCard);
      const openCardByNuid = new Map<string, CoreCardRecord>();
      for (const c of openCards) openCardByNuid.set(c.nuid, c);
      const openLinks = world.links.filter(
        (l) => !l.isSecret && openCardByNuid.has(l.sourceNuid) && openCardByNuid.has(l.targetNuid),
      );

      // Gate 1: Template Mining (prose + optional AST-passed code snippets).
      const proseCandidates = mineProseTemplates(openCards, openLinks, { minSupport: 1 });
      const codeCandidates = codeSnippets.length > 0 ? mineCodeTemplates(codeSnippets) : [];
      const candidates = [...proseCandidates, ...codeCandidates];

      const existingById = new Map<string, SleipnirRuleEntry>();
      for (const e of entries) existingById.set(e.rule.id, e);

      let acceptedByNcd = 0;
      let rejectedByNcd = 0;
      let rejectedByTir = 0;

      const mergedById = new Map<string, SleipnirRuleEntry>(existingById);

      for (const rule of candidates) {
        const corpus = buildRuleCorpus(rule, openCardByNuid, openCards, openLinks, codeSnippets);
        // Never memorize 1-off examples.
        if (corpus.texts.length < 2) {
          rejectedByNcd += 1;
          continue;
        }

        // Gate 2: Forseti NCD Kolmogorov Compression Gate.
        const ncd = scoreTemplateCompressionSavings(rule.pattern, corpus.texts, {
          observerRole: role,
        });
        if (!ncd.compressesCorpus || ncd.compressionSavingsMilli <= 0) {
          rejectedByNcd += 1;
          continue;
        }

        // Gate 3: Bifröst Optics [BIAS/TIR] echo-chamber guard.
        // In Snell's Law, TIR occurs inside a denser echo medium (observerIndex > sourceIndex)
        // when sin(incidence) >= sourceIndex / observerIndex (sin 45° = 0.707 > 1000/2400 = 0.417).
        const allModelOrigin = rule.modality === 'prose' && isModelOriginOnly(corpus.cards);
        const refraction = evaluateOpticalRefraction({
          observerIndexMilli: allModelOrigin ? 2400 : 1050,
          sourceIndexMilli: 1000,
          incidenceDeg: 45,
          isClosedLoop: allModelOrigin,
        });
        if (refraction.biasFlag === '[BIAS/TIR]') {
          rejectedByTir += 1;
          continue;
        }

        acceptedByNcd += 1;
        const prev = mergedById.get(rule.id);
        const nextRule: BidirectionalTemplateRule = prev
          ? {
              ...rule,
              supportCount: Math.max(prev.rule.supportCount, rule.supportCount),
              confidenceMilli: Math.max(prev.rule.confidenceMilli, rule.confidenceMilli),
              fitnessMilli: Math.max(prev.rule.fitnessMilli, rule.fitnessMilli),
            }
          : rule;
        mergedById.set(rule.id, {
          rule: nextRule,
          compressionSavingsMilli: ncd.compressionSavingsMilli,
          netSavingsBytes: ncd.netSavingsBytes,
          hits: prev?.hits ?? 0,
          misses: prev?.misses ?? 0,
          tirVerified: true,
        });
      }

      // Gate 4: Slime-Mold selection + deterministic fitness cap.
      const allRules = Array.from(mergedById.values()).map((e) => e.rule);
      const selection = runSlimeMoldTemplateSelection(allRules, pendingOutcomes);
      pendingOutcomes = [];
      const prunedSet = new Set(selection.prunedRuleIds);
      const nextEntries: SleipnirRuleEntry[] = [];
      for (const surviving of selection.survivingRules) {
        if (prunedSet.has(surviving.id)) continue;
        const meta = mergedById.get(surviving.id);
        if (!meta) continue;
        nextEntries.push({ ...meta, rule: surviving });
      }
      nextEntries.sort((a, b) => {
        if (b.rule.fitnessMilli !== a.rule.fitnessMilli) return b.rule.fitnessMilli - a.rule.fitnessMilli;
        return compareCodeUnit(a.rule.id, b.rule.id);
      });
      entries = nextEntries.slice(0, maxRules);

      const avgCompressionSavingsMilli = computeAvgSavings();
      const summary: Omit<SleipnirMiningReport, 'rules'> = {
        minedCandidates: candidates.length,
        acceptedByNcd,
        rejectedByNcd,
        rejectedByTir,
        prunedBySlimeMold: selection.prunedRuleIds.length,
        activeRuleCount: entries.length,
        avgCompressionSavingsMilli,
      };
      lastMiningReport = summary;
      save();

      return { ...summary, rules: [...entries] };
    },

    matchEar(inputText: string): SleipnirEarResult {
      const text = String(inputText ?? '').trim();
      let checkedRules = 0;
      for (let i = 0; i < entries.length; i += 1) {
        const entry = entries[i];
        if (entry.rule.fitnessMilli < 400) continue;
        checkedRules += 1;
        const parsed = parseWithBidirectionalTemplate(entry.rule, text);
        if (parsed.matched) {
          const tokensSavedEstimate = estimateTokensSaved(text);
          entries[i] = { ...entry, hits: entry.hits + 1 };
          reflexParseHits += 1;
          estimatedLlmTokensSaved += tokensSavedEstimate;
          pendingOutcomes.push({ ruleId: entry.rule.id, hit: true, hardVerifier: 'ast_parse' });
          save();
          return {
            matched: true,
            ruleId: entry.rule.id,
            modality: entry.rule.modality,
            pattern: entry.rule.pattern,
            bindings: parsed.bindings,
            tokensSavedEstimate,
          };
        }
      }
      reflexMisses += 1;
      save();
      return { matched: false, checkedRules };
    },

    realizeMouth(ruleId: string, bindings: Readonly<Record<string, string>>): SleipnirMouthResult {
      const idx = entries.findIndex((e) => e.rule.id === ruleId);
      if (idx < 0) {
        return { ok: false, error: 'rule_not_found' };
      }
      const entry = entries[idx];
      const realized = realizeWithBidirectionalTemplate(entry.rule, bindings);
      if (!realized.ok) {
        entries[idx] = { ...entry, misses: entry.misses + 1 };
        pendingOutcomes.push({ ruleId: entry.rule.id, hit: false });
        save();
        return { ok: false, error: 'missing_slots', missingSlots: realized.missingSlots };
      }
      const tokensSavedEstimate = estimateTokensSaved(realized.text);
      entries[idx] = { ...entry, hits: entry.hits + 1 };
      reflexRealizeHits += 1;
      estimatedLlmTokensSaved += tokensSavedEstimate;
      pendingOutcomes.push({ ruleId: entry.rule.id, hit: true, hardVerifier: 'ac3_seam' });
      save();
      return {
        ok: true,
        ruleId: entry.rule.id,
        text: realized.text,
        tokensSavedEstimate,
      };
    },

    checkSeams(stages, initialFacts) {
      return checkTemplateSeamConsistencyAc3(stages, initialFacts ? { initialFacts } : {});
    },

    getEntries: () => [...entries],

    getMetrics: () => ({
      activeRuleCount: entries.length,
      reflexParseHits,
      reflexRealizeHits,
      reflexMisses,
      estimatedLlmTokensSaved,
      avgCompressionSavingsMilli: computeAvgSavings(),
      lastMiningReport,
    }),
  };
}
