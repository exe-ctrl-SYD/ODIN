// @target: /packages/core/src/knowledge/huginn/systemBoundaryGuard.ts [new file] | @lang: typescript | @theory: Capability-Based Access Control & Epistemic Hygiene
// @intent: Pure epistemic firewall preventing Odin Core system anchors, 102 SIG codes, Norse Pantheon names, LoreScript directives, and lexical CONCEPT:* dictionary templates from self-ingestion into whispers, cards, or Yggdrasil synsets.

import { ALL_RECOGNIZED_SIGILS, isConceptId } from '../../cards/nuid';
import type { CoreCardRecord } from '../../persistence/store';

export const SYSTEM_PROTECTED_NUIDS = new Set<string>([
  'ODIN-RUNE-ROOT-FE-SYD',
  'ODIN-SYS-ROOT-FE-SYD',
]);

/**
 * Common everyday English words that happen to collide with 3-letter SIG codes
 * when lowercased inside ordinary prose/glosses.
 */
export const ENGLISH_WORD_SIG_EXCEPTIONS = new Set<string>([
  'act',
  'arc',
  'art',
  'con',
  'foe',
  'hex',
  'law',
  'per',
  'pro',
  'sat',
  'sec',
  'sex',
]);

const ALL_SIG_CODES_UPPER = new Set<string>(
  Object.keys(ALL_RECOGNIZED_SIGILS).map((k) => k.toUpperCase()),
);

const UNAMBIGUOUS_SIG_CODES_LOWER = new Set<string>(
  Object.keys(ALL_RECOGNIZED_SIGILS)
    .map((k) => k.trim().toLowerCase())
    .filter((low) => low.length > 0 && !ENGLISH_WORD_SIG_EXCEPTIONS.has(low)),
);

export const ODIN_PANTHEON_AND_META_TERMS = new Set<string>([
  // Norse Pantheon & Valkyrie roster (AGENTS.md §8)
  'odin',
  'huginn',
  'muninn',
  'yggdrasil',
  'mimir',
  'norn',
  'norns',
  'gungnir',
  'bifrost',
  'midgard',
  'edda',
  'heimdall',
  'hlidskjalf',
  'valkyrie',
  'valkyries',
  'freya',
  'skuld',
  'sigrun',
  'brynhildr',
  'rota',
  'eir',
  // Odin architecture, Rune, and training pipeline terms
  'rune_context',
  'lorescript',
  'lore_context',
  'nuid',
  'nuids',
  'sig',
  'sigs',
  'sigil',
  'sigils',
  'tbd',
  'synset',
  'synsets',
  'hypernym',
  'hypernyms',
  'hyponym',
  'hyponyms',
  'meronym',
  'meronyms',
  'holonym',
  'holonyms',
  'ncclm',
  'goap',
  'htn',
  'ucs',
  'bsp',
  'slm',
  'llm',
  'jsonl',
  'json',
  'sft',
  'dpo',
  'odin_core',
  'unlinked_reference',
]);

export interface ReserveCheckOptions {
  /** When true (mentions, linkedTargets, unlinked refs), ALL uppercase SIG codes (including ART/LAW/PER) are blocked. */
  strictUppercaseSig?: boolean;
}

/**
 * Returns true if the card is an Odin system/root anchor (`RUNE` / `ODIN-RUNE-ROOT-FE-SYD`)
 * whose fields, prose, and [[mentions]] must never be harvested for whispers or re-classification.
 */
export function isSystemProtectedCard(
  card:
    | Pick<CoreCardRecord, 'nuid' | 'id' | 'sig' | 'type' | 'templateId' | 'tags' | 'fields'>
    | null
    | undefined,
): boolean {
  if (!card) return false;
  const nuidUpper = String(card.nuid || card.id || '').trim().toUpperCase();
  if (nuidUpper && SYSTEM_PROTECTED_NUIDS.has(nuidUpper)) return true;

  const sigUpper = String(card.sig || card.type || '').trim().toUpperCase();
  if (sigUpper === 'RUNE') return true;

  const tplLower = String(card.templateId || '').trim().toLowerCase();
  if (tplLower === 'odin-rune') return true;

  const tags = card.tags ?? [];
  for (let i = 0; i < tags.length; i += 1) {
    const low = String(tags[i] ?? '').trim().toLowerCase();
    if (low === 'odin-core' || low === 'system-anchor') return true;
  }

  const protectedFlag = card.fields?.odin_system_protected;
  if (protectedFlag === true || protectedFlag === 'true') return true;
  return false;
}

/**
 * Returns true if the card is a materialized Yggdrasil dictionary `CONCEPT:*` card
 * (which belongs to `yggdrasil-lexical-node`, not domain entity templates like `flora-v2-1`).
 */
export function isLexicalConceptCard(
  card: Pick<CoreCardRecord, 'nuid' | 'id' | 'tags' | 'fields'> | null | undefined,
): boolean {
  if (!card) return false;
  const rawId = String(card.nuid || card.id || '').trim();
  if (rawId && isConceptId(rawId)) return true;

  const hasSynsetId =
    typeof card.fields?.cpt_synset_id === 'string' && card.fields.cpt_synset_id.trim().length > 0;
  if (!hasSynsetId) return false;

  const tags = card.tags ?? [];
  for (let i = 0; i < tags.length; i += 1) {
    if (String(tags[i] ?? '').trim().toLowerCase() === 'concept') return true;
  }
  return false;
}

/**
 * Returns true if the text is a LoreScript directive (`@LORE_CONTEXT 1`, `@QUERY:...`),
 * NUID (`ODIN-RUNE-ROOT-FE-SYD`), `CONCEPT:` ID, or prompt-echoed meta-reference wrapper.
 */
export function isNuidOrLoreDirective(raw: string): boolean {
  const s = String(raw ?? '').trim();
  if (!s) return false;
  if (s.startsWith('@')) return true;
  if (/^CONCEPT:[a-z0-9_.-]+$/i.test(s)) return true;
  if (/^[A-Z0-9]{2,8}-[A-Z]{2,5}-[A-Z0-9]{2,12}-[A-Z]{2}-[A-Z0-9]{2,8}$/.test(s)) return true;
  if (s.includes('[[') || s.includes(']]')) return true;
  if (/^\[[A-Z]{2,5}\](?:\s|$)/.test(s)) return true;
  if (/^unlinked\s+reference\b/i.test(s)) return true;
  if (/@(?:rune_context|lore_context|context|query|concept|act|task|method)\b|\b(?:odin\s+core|anchored\s+domain\s+nodes)\b/i.test(s)) return true;
  return false;
}

/** Domain-neutral alias for `isNuidOrLoreDirective`. */
export const isNuidOrRuneDirective = isNuidOrLoreDirective;

/**
 * Returns true if the candidate term/reference is a reserved Odin SIG code, Pantheon name,
 * LoreScript directive, NUID, or system identifier that must not be defined as world lore.
 */
export function isReservedSigOrSystemRef(
  raw: string,
  options: ReserveCheckOptions = {},
): boolean {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return true;
  if (isNuidOrLoreDirective(trimmed)) return true;

  const unwrapped = trimmed.replace(/^\[+|\]+$/g, '').trim();
  if (!unwrapped) return true;

  const low = unwrapped.toLowerCase();
  const upper = unwrapped.toUpperCase();

  if (ODIN_PANTHEON_AND_META_TERMS.has(low)) return true;
  if (UNAMBIGUOUS_SIG_CODES_LOWER.has(low)) return true;

  if (options.strictUppercaseSig !== false) {
    if (ALL_SIG_CODES_UPPER.has(upper) && unwrapped === upper) return true;
    if (ALL_SIG_CODES_UPPER.has(upper) && unwrapped.length <= 4 && !ENGLISH_WORD_SIG_EXCEPTIONS.has(low)) {
      return true;
    }
  }
  return false;
}

/**
 * Validates and cleans a candidate whisper title before staging or card creation.
 * Returns null if the title echoes prompt boilerplate, system anchors, or reserved SIG codes.
 */
export function sanitizeWhisperTargetTitle(raw: string): string | null {
  const trimmed = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (trimmed.length < 2 || trimmed.length > 80) return null;
  if (isNuidOrLoreDirective(trimmed)) return null;
  if (isReservedSigOrSystemRef(trimmed, { strictUppercaseSig: true })) return null;
  if (/\b(?:unlinked\s+reference|odin\s+core|anchored\s+domain|domain\s+nodes)\b/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}
