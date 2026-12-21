// @target: /packages/core/src/infra/metadataReconciler.ts [new file] | @lang: typescript | @theory: Pure Functional Reconciliation & Epistemic Boundary Isolation
// @intent: Opt-in pure metadata reconciler ported from LoreEngine's metadataReconciler.ts, decoupled onto ODIN Box & Lid cards with Heimdall sealed-boundary filtering.

import { getDefaultTemplateForSig } from '../cards/templateRegistry';
import { compareCodeUnit } from '../kernel/fixedMath';

export interface ReconcilableCard {
  readonly id: string;
  readonly title: string;
  readonly sig?: string | null;
  readonly type?: string | null;
  readonly content?: string | null;
  readonly boundary?: { readonly state?: string } | null;
  readonly officialMetadata?: Record<string, string>;
  readonly flaggedMetadata?: Record<string, string>;
}

export type ParsedAttributeValue =
  | { readonly kind: 'literal'; readonly raw: string }
  | { readonly kind: 'reference'; readonly raw: string; readonly targetTitle: string };

export interface InlineAttributeBlock {
  readonly targetId: string;
  readonly attributes: Record<string, string>;
  readonly parsedValues: Record<string, ParsedAttributeValue>;
}

export interface AttributeRefEdge {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly label: string;
  readonly isBidirectional: false;
}

export interface MetadataDelta {
  readonly official: Map<string, Record<string, string>>;
  readonly flagged: Map<string, Record<string, string>>;
  readonly deferred: boolean;
}

export interface MetadataReconcilerOptions {
  /** When false, delta creation defers cleanly without wiping persisted metadata. Default true. */
  readonly catalogReady?: boolean;
  /** Optional override returning allowed toolkit field names for a resolved SIG. */
  readonly allowedFieldsForSig?: (sig: string) => ReadonlySet<string>;
  /** Observer role for Heimdall sealed-boundary enforcement. Default `'external'`. */
  readonly observerRole?: string;
}

function buildTypeToSigMap(): Record<string, string | null> {
  const map: Record<string, string | null> = Object.create(null);
  map.Entity = 'CHA';
  map.Person = 'CHA';
  map.Character = 'CHA';
  map.Location = 'LOC';
  map.Faction = 'FAC';
  map.Item = 'ITM';
  map.Event = 'EVN';
  map.Other = null;
  map.Rule = null;
  map.Class = null;
  map.Mechanic = null;
  map.Homebrew = null;
  map.Trait = null;
  map.Scene = null;
  map.Chapter = null;
  map.Session_Note = null;
  map.Outline = null;
  return Object.freeze(map);
}

/** Maps LoreEngine display card types to canonical toolkit catalog SIGs. */
export const LORE_CARD_TYPE_TO_SIG: Readonly<Record<string, string | null>> = buildTypeToSigMap();

const sigFieldCache = new Map<string, ReadonlySet<string>>();

function resolveCardSig(card: ReconcilableCard): string | null {
  if (typeof card.sig === 'string' && card.sig.trim().length > 0) {
    return card.sig.trim().toUpperCase();
  }
  const typeKey = typeof card.type === 'string' ? card.type.trim() : '';
  if (!typeKey) return null;
  if (Object.prototype.hasOwnProperty.call(LORE_CARD_TYPE_TO_SIG, typeKey)) {
    return LORE_CARD_TYPE_TO_SIG[typeKey];
  }
  if (/^[A-Za-z]{3}$/.test(typeKey)) {
    return typeKey.toUpperCase();
  }
  return null;
}

function defaultAllowedFieldsForSig(sig: string): ReadonlySet<string> {
  const cached = sigFieldCache.get(sig);
  if (cached) return cached;
  const tpl = getDefaultTemplateForSig(sig);
  const allowed = new Set<string>();
  if (tpl) {
    for (let s = 0; s < tpl.sections.length; s += 1) {
      const sec = tpl.sections[s];
      for (let f = 0; f < sec.fields.length; f += 1) {
        const field = sec.fields[f];
        if (field.id) allowed.add(field.id);
        if (field.label) allowed.add(field.label);
        if (field.path) allowed.add(field.path);
      }
      const subs = sec.subsections ?? [];
      for (let u = 0; u < subs.length; u += 1) {
        const subFields = subs[u].fields;
        for (let f = 0; f < subFields.length; f += 1) {
          const field = subFields[f];
          if (field.id) allowed.add(field.id);
          if (field.label) allowed.add(field.label);
          if (field.path) allowed.add(field.path);
        }
      }
    }
  }
  sigFieldCache.set(sig, allowed);
  return allowed;
}

function isCardVisible(card: ReconcilableCard, observerRole: string): boolean {
  if (observerRole === 'creator') return true;
  return card.boundary?.state !== 'sealed';
}

function splitRespectingWikiLinks(body: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let bracketDepth = 0;
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i];
    const next = body[i + 1];
    if (ch === '[' && next === '[') {
      bracketDepth += 1;
      i += 1;
      continue;
    }
    if (ch === ']' && next === ']') {
      if (bracketDepth > 0) bracketDepth -= 1;
      i += 1;
      continue;
    }
    if (ch === ',' && bracketDepth === 0) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  if (start < body.length) {
    parts.push(body.slice(start));
  }
  return parts;
}

function parseSingleAttributeValue(rawValue: string): ParsedAttributeValue {
  const raw = rawValue.trim();
  if (raw.startsWith('[[') && raw.endsWith(']]') && raw.length > 4) {
    const inner = raw.slice(2, -2).trim();
    if (inner.length > 0 && !inner.includes('[[') && !inner.includes(']]')) {
      return { kind: 'reference', raw, targetTitle: inner };
    }
  }
  return { kind: 'literal', raw };
}

/**
 * Parses inline attribute blocks `[[Target]](|Key: Val, Traits: [[Ref]]|)` using
 * single-pass `indexOf` scanning (96 MB heap friendly, zero whole-doc split).
 */
export function parseInlineAttributeBlocks(content: string): InlineAttributeBlock[] {
  const blocks: InlineAttributeBlock[] = [];
  if (!content) return blocks;

  let cursor = 0;
  while (cursor < content.length) {
    const openLink = content.indexOf('[[', cursor);
    if (openLink === -1) break;
    const closeLink = content.indexOf(']]', openLink + 2);
    if (closeLink === -1) break;

    if (content.slice(closeLink + 2, closeLink + 4) !== '(|') {
      cursor = closeLink + 2;
      continue;
    }

    const blockClose = content.indexOf('|)', closeLink + 4);
    if (blockClose === -1) break;

    const targetId = content.slice(openLink + 2, closeLink).trim();
    const body = content.slice(closeLink + 4, blockClose);
    cursor = blockClose + 2;

    if (!targetId) continue;

    const attributes: Record<string, string> = Object.create(null);
    const parsedValues: Record<string, ParsedAttributeValue> = Object.create(null);
    const pairs = splitRespectingWikiLinks(body);

    for (let i = 0; i < pairs.length; i += 1) {
      const pair = pairs[i];
      const colonIdx = pair.indexOf(':');
      if (colonIdx <= 0) continue;
      const key = pair.slice(0, colonIdx).trim();
      if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      const valueStr = pair.slice(colonIdx + 1).trim();
      attributes[key] = valueStr;
      parsedValues[key] = parseSingleAttributeValue(valueStr);
    }

    blocks.push({ targetId, attributes, parsedValues });
  }

  return blocks;
}

function shallowEqual(a: Record<string, string> | undefined, b: Record<string, string>): boolean {
  const left = a ?? {};
  const aKeys = Object.keys(left);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (let i = 0; i < aKeys.length; i += 1) {
    const k = aKeys[i];
    if (!Object.prototype.hasOwnProperty.call(b, k) || left[k] !== b[k]) return false;
  }
  return true;
}

function cloneToPlain(rec: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  const keys = Object.keys(rec).sort(compareCodeUnit);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    out[k] = rec[k];
  }
  return out;
}

/**
 * Builds a deterministic `MetadataDelta` from inline attribute blocks across visible cards.
 * Enforces Heimdall sealed-boundary isolation unless `observerRole === 'creator'`.
 */
export function buildMetadataDelta<T extends ReconcilableCard>(
  cards: Readonly<Record<string, T>>,
  options: MetadataReconcilerOptions = {},
): MetadataDelta {
  if (options.catalogReady === false) {
    return { official: new Map(), flagged: new Map(), deferred: true };
  }

  const observerRole = options.observerRole ?? 'external';
  const lookupAllowed = options.allowedFieldsForSig ?? defaultAllowedFieldsForSig;
  const cardIds = Object.keys(cards).sort(compareCodeUnit);

  const titleToId = new Map<string, string>();
  for (let i = 0; i < cardIds.length; i += 1) {
    const card = cards[cardIds[i]];
    if (!card || !isCardVisible(card, observerRole)) continue;
    titleToId.set(card.title.toLowerCase(), card.id);
  }

  const officialAcc = new Map<string, Record<string, string>>();
  const flaggedAcc = new Map<string, Record<string, string>>();

  for (let i = 0; i < cardIds.length; i += 1) {
    const sourceCard = cards[cardIds[i]];
    if (!sourceCard || !sourceCard.content || !isCardVisible(sourceCard, observerRole)) continue;

    const injections = parseInlineAttributeBlocks(sourceCard.content);
    for (let j = 0; j < injections.length; j += 1) {
      const injection = injections[j];
      const targetId = titleToId.get(injection.targetId.toLowerCase());
      if (!targetId) continue;

      const targetCard = cards[targetId];
      if (!targetCard || !isCardVisible(targetCard, observerRole)) continue;

      let official = officialAcc.get(targetId);
      let flagged = flaggedAcc.get(targetId);
      if (!official || !flagged) {
        official = {};
        flagged = {};
        officialAcc.set(targetId, official);
        flaggedAcc.set(targetId, flagged);
      }

      const sig = resolveCardSig(targetCard);
      const allowedFields = sig ? lookupAllowed(sig) : null;
      const attrKeys = Object.keys(injection.attributes).sort(compareCodeUnit);
      for (let k = 0; k < attrKeys.length; k += 1) {
        const key = attrKeys[k];
        const value = injection.attributes[key];
        if (allowedFields && allowedFields.has(key)) {
          official[key] = value;
        } else {
          flagged[key] = value;
        }
      }
    }
  }

  return { official: officialAcc, flagged: flaggedAcc, deferred: false };
}

/**
 * Purely applies a `MetadataDelta` to a card dictionary with structural sharing.
 * Returns input unchanged if `delta.deferred` is true.
 */
export function applyMetadataDelta<T extends ReconcilableCard>(
  cards: Record<string, T>,
  delta: MetadataDelta,
): Record<string, T> {
  if (delta.deferred) return cards;

  const next: Record<string, T> = {};
  const cardIds = Object.keys(cards).sort(compareCodeUnit);
  for (let i = 0; i < cardIds.length; i += 1) {
    const id = cardIds[i];
    const card = cards[id];
    const official = delta.official.has(id) ? cloneToPlain(delta.official.get(id)!) : {};
    const flagged = delta.flagged.has(id) ? cloneToPlain(delta.flagged.get(id)!) : {};

    const officialSame = shallowEqual(card.officialMetadata, official);
    const flaggedSame = shallowEqual(card.flaggedMetadata, flagged);
    if (officialSame && flaggedSame) {
      next[id] = card;
    } else {
      next[id] = { ...card, officialMetadata: official, flaggedMetadata: flagged };
    }
  }

  return next;
}

/** Convenience: builds and applies a `MetadataDelta` in one pure pass. */
export function reconcileAllMetadata<T extends ReconcilableCard>(
  cards: Record<string, T>,
  options: MetadataReconcilerOptions = {},
): Record<string, T> {
  return applyMetadataDelta(cards, buildMetadataDelta(cards, options));
}

/**
 * Collects unique inline attribute block targets that do not match any visible card title.
 */
export function collectMissingAttributeTargets<T extends ReconcilableCard>(
  cards: Readonly<Record<string, T>>,
  options: Pick<MetadataReconcilerOptions, 'observerRole'> = {},
): string[] {
  const observerRole = options.observerRole ?? 'external';
  const cardIds = Object.keys(cards).sort(compareCodeUnit);
  const knownTitles = new Set<string>();
  for (let i = 0; i < cardIds.length; i += 1) {
    const card = cards[cardIds[i]];
    if (card && isCardVisible(card, observerRole)) {
      knownTitles.add(card.title.toLowerCase());
    }
  }

  const missing: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < cardIds.length; i += 1) {
    const card = cards[cardIds[i]];
    if (!card || !card.content || !isCardVisible(card, observerRole)) continue;
    const blocks = parseInlineAttributeBlocks(card.content);
    for (let j = 0; j < blocks.length; j += 1) {
      const lower = blocks[j].targetId.toLowerCase();
      if (knownTitles.has(lower) || seen.has(lower)) continue;
      seen.add(lower);
      missing.push(blocks[j].targetId);
    }
  }

  return missing;
}

/**
 * Collects unique reference-valued attribute targets (`[[Title]]` inside attribute values)
 * that do not match any visible card title.
 */
export function collectMissingAttributeReferenceTargets<T extends ReconcilableCard>(
  cards: Readonly<Record<string, T>>,
  options: Pick<MetadataReconcilerOptions, 'observerRole'> = {},
): string[] {
  const observerRole = options.observerRole ?? 'external';
  const cardIds = Object.keys(cards).sort(compareCodeUnit);
  const knownTitles = new Set<string>();
  for (let i = 0; i < cardIds.length; i += 1) {
    const card = cards[cardIds[i]];
    if (card && isCardVisible(card, observerRole)) {
      knownTitles.add(card.title.toLowerCase());
    }
  }

  const missing: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < cardIds.length; i += 1) {
    const card = cards[cardIds[i]];
    if (!card || !card.content || !isCardVisible(card, observerRole)) continue;
    const blocks = parseInlineAttributeBlocks(card.content);
    for (let j = 0; j < blocks.length; j += 1) {
      const parsed = blocks[j].parsedValues;
      const keys = Object.keys(parsed).sort(compareCodeUnit);
      for (let k = 0; k < keys.length; k += 1) {
        const val = parsed[keys[k]];
        if (val.kind !== 'reference') continue;
        const lower = val.targetTitle.toLowerCase();
        if (knownTitles.has(lower) || seen.has(lower)) continue;
        seen.add(lower);
        missing.push(val.targetTitle);
      }
    }
  }

  return missing;
}

/**
 * Derives deduplicated labeled `AttributeRefEdge` records from reference-valued attributes
 * among visible cards. Sealed cards never emit or receive edges for non-creator observers.
 */
export function collectAttributeRefEdges<T extends ReconcilableCard>(
  cards: Readonly<Record<string, T>>,
  options: Pick<MetadataReconcilerOptions, 'observerRole'> = {},
): AttributeRefEdge[] {
  const observerRole = options.observerRole ?? 'external';
  const cardIds = Object.keys(cards).sort(compareCodeUnit);
  const titleToId = new Map<string, string>();
  for (let i = 0; i < cardIds.length; i += 1) {
    const card = cards[cardIds[i]];
    if (card && isCardVisible(card, observerRole)) {
      titleToId.set(card.title.toLowerCase(), card.id);
    }
  }

  const seen = new Set<string>();
  const edges: AttributeRefEdge[] = [];
  for (let i = 0; i < cardIds.length; i += 1) {
    const hostCard = cards[cardIds[i]];
    if (!hostCard || !hostCard.content || !isCardVisible(hostCard, observerRole)) continue;

    const blocks = parseInlineAttributeBlocks(hostCard.content);
    for (let j = 0; j < blocks.length; j += 1) {
      const parsed = blocks[j].parsedValues;
      const keys = Object.keys(parsed).sort(compareCodeUnit);
      for (let k = 0; k < keys.length; k += 1) {
        const key = keys[k];
        const val = parsed[key];
        if (val.kind !== 'reference') continue;

        const targetId = titleToId.get(val.targetTitle.toLowerCase());
        if (!targetId) continue;

        const edgeId = `${hostCard.id}::attr::${key}::${targetId}`;
        if (seen.has(edgeId)) continue;
        seen.add(edgeId);

        edges.push({
          id: edgeId,
          sourceId: hostCard.id,
          targetId,
          label: key,
          isBidirectional: false,
        });
      }
    }
  }

  return edges;
}
