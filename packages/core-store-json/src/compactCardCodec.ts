// @target: /packages/core-store-json/src/compactCardCodec.ts [new file] | @lang: typescript | @theory: 1:1 Storage Deduplication & Backward-Compatible Envelope Hydration
// @intent: Shared compact card serializer/hydrator used by both Mimir vault.json persistence and Urðarbrunnr cartridge ROM shards so both paths emit identical compact Wave C card envelopes without breaking legacy v1 reads or Heimdall sealed boundaries.

import {
  defaultPermsForBoundaryState,
  type CoreCardRecord,
  type CoreNodeBoundary,
  type NodeContainmentState,
} from '@workspace/core';

export const CARD_ENVELOPE_VERSION = 2;

function isSealedOrIsolatedState(state: NodeContainmentState | undefined): boolean {
  return state === 'sealed' || state === 'isolated';
}

/**
 * Reconstructs structured code-index card prose from canonical `fields` when
 * raw `content` was omitted at persistence time. Returns `null` for non-code
 * cards or cards spilled to OdrerirBlobStore (`fields.contentRef`).
 */
export function synthesizeStructuredCardContent(
  card: Pick<CoreCardRecord, 'sig' | 'type' | 'fields' | 'boundary'>,
): string | null {
  const fields = card.fields;
  if (!fields || typeof fields !== 'object') return null;
  if (typeof fields.contentRef === 'string' && fields.contentRef.length > 0) return null;

  const sig = String(card.sig || card.type || '').trim().toUpperCase();
  const sealed = isSealedOrIsolatedState(card.boundary?.state);

  if (
    typeof fields.symbol_name === 'string' &&
    typeof fields.symbol_kind === 'string' &&
    typeof fields.span === 'string'
  ) {
    if (sealed) return 'Sealed symbol.';
    const lines: string[] = [`${fields.symbol_kind} ${fields.symbol_name} at ${fields.span}`];
    if (typeof fields.signature === 'string' && fields.signature) {
      lines.push(`Signature: ${fields.signature}`);
    }
    if (typeof fields.doc_summary === 'string' && fields.doc_summary) {
      lines.push(`Summary: ${fields.doc_summary}`);
    }
    if (typeof fields.members_preview === 'string' && fields.members_preview) {
      lines.push(`Members: ${fields.members_preview}`);
    }
    if (typeof fields.calls_preview === 'string' && fields.calls_preview) {
      lines.push(`Calls: ${fields.calls_preview}`);
    }
    if (typeof fields.const_table_summary === 'string' && fields.const_table_summary) {
      lines.push(`Entries: ${fields.const_table_summary}`);
    }
    return lines.join('\n');
  }

  if (sig === 'MOD' && typeof fields.file_path === 'string' && typeof fields.line_count === 'number') {
    if (sealed) return 'Sealed module source.';
    const intent =
      typeof fields.intent === 'string' && fields.intent
        ? fields.intent
        : typeof fields.intent_summary === 'string' && fields.intent_summary
          ? fields.intent_summary
          : '';
    return intent
      ? `Source module ${fields.file_path} (${fields.line_count} lines).\nIntent: ${intent}`
      : `Source module ${fields.file_path} (${fields.line_count} lines).`;
  }

  return null;
}

function isSingleFileVorEcho(
  card: Pick<CoreCardRecord, 'fields' | 'boundary'>,
  content: string,
): boolean {
  const fields = card.fields;
  if (!fields || isSealedOrIsolatedState(card.boundary?.state)) return false;
  if (
    typeof fields.symbol_name !== 'string' ||
    typeof fields.symbol_kind !== 'string' ||
    typeof fields.span !== 'string'
  ) {
    return false;
  }
  const singleEcho =
    typeof fields.doc_summary === 'string' && fields.doc_summary
      ? `${fields.symbol_kind} ${fields.symbol_name} at ${fields.span}\nDoc: ${fields.doc_summary}`
      : `${fields.symbol_kind} ${fields.symbol_name} at ${fields.span}`;
  return content === singleEcho;
}

/**
 * Compacts a `CoreCardRecord` for disk persistence (vault.json or ROM shards):
 * - Omits `id` when equal to `nuid`.
 * - Omits `type` when equal to `sig`.
 * - Omits `content` when empty or exactly reconstructible from structured `fields`.
 * - On non-sealed/non-isolated boundaries, omits default `*PermMilli`, default
 *   `open`/`public` clearance, and `summaryDigest` when equal to `fields.summary`.
 * Preserves sealed/isolated `summaryDigest` and `clearance` verbatim (Heimdall safety).
 */
export function compactCardForPersistence(card: CoreCardRecord): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const keys = Object.keys(card);
  const fields = card.fields && typeof card.fields === 'object' ? card.fields : undefined;
  const hasContentRef = typeof fields?.contentRef === 'string' && fields.contentRef.length > 0;
  const synthesized = !hasContentRef ? synthesizeStructuredCardContent(card) : null;

  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const value = (card as unknown as Record<string, unknown>)[key];
    if (value === undefined) continue;
    if (key === 'id' && value === card.nuid) continue;
    if (key === 'type' && value === card.sig) continue;
    if (key === 'content' && typeof value === 'string') {
      if (value === '') continue;
      if (synthesized !== null && value === synthesized) continue;
      if (isSingleFileVorEcho(card, value)) continue;
    }
    if (key === 'boundary' && value && typeof value === 'object') {
      const b = value as CoreNodeBoundary;
      const state = b.state;
      if (isSealedOrIsolatedState(state)) {
        out.boundary = b;
        continue;
      }
      const defs = defaultPermsForBoundaryState(state);
      const compactBoundary: Record<string, unknown> = { state };
      if (b.epistemicPermMilli !== undefined && b.epistemicPermMilli !== defs.epistemicPermMilli) {
        compactBoundary.epistemicPermMilli = b.epistemicPermMilli;
      }
      if (b.causalPermMilli !== undefined && b.causalPermMilli !== defs.causalPermMilli) {
        compactBoundary.causalPermMilli = b.causalPermMilli;
      }
      if (b.kineticPermMilli !== undefined && b.kineticPermMilli !== defs.kineticPermMilli) {
        compactBoundary.kineticPermMilli = b.kineticPermMilli;
      }
      if (b.physicalPermMilli !== undefined && b.physicalPermMilli !== defs.physicalPermMilli) {
        compactBoundary.physicalPermMilli = b.physicalPermMilli;
      }
      if (b.clearance !== undefined && !(state === 'open' && b.clearance === 'public')) {
        compactBoundary.clearance = b.clearance;
      }
      if (b.shadowGated === true) {
        compactBoundary.shadowGated = true;
      }
      if (typeof b.summaryDigest === 'string' && b.summaryDigest.length > 0) {
        const fieldSummary = typeof fields?.summary === 'string' ? fields.summary : '';
        const isDup =
          fieldSummary.length > 0 &&
          (b.summaryDigest === fieldSummary || b.summaryDigest === fieldSummary.slice(0, 220));
        if (!isDup) {
          compactBoundary.summaryDigest = b.summaryDigest;
        }
      }
      // Preserve any additional optional boundary metadata (e.g., owner/locks/custom flags)
      for (const bk of Object.keys(b)) {
        if (
          bk === 'state' ||
          bk === 'epistemicPermMilli' ||
          bk === 'causalPermMilli' ||
          bk === 'kineticPermMilli' ||
          bk === 'physicalPermMilli' ||
          bk === 'clearance' ||
          bk === 'shadowGated' ||
          bk === 'summaryDigest'
        ) {
          continue;
        }
        const bv = (b as unknown as Record<string, unknown>)[bk];
        if (bv !== undefined) compactBoundary[bk] = bv;
      }
      out.boundary = compactBoundary;
      continue;
    }
    out[key] = value;
  }
  return out;
}

/**
 * Hydrates either a legacy v1 card or a Wave C compact v2 card into a complete
 * `CoreCardRecord`. Preserves empty `content: ''` on `contentRef`-spilled cards
 * so blob-aware readers fetch raw prose from `OdrerirBlobStore`.
 */
export function hydratePersistedCard(raw: unknown): CoreCardRecord {
  if (!raw || typeof raw !== 'object') return raw as CoreCardRecord;
  const r = raw as Record<string, unknown>;
  const nuid = typeof r.nuid === 'string' ? r.nuid : typeof r.id === 'string' ? r.id : '';
  const id = typeof r.id === 'string' && r.id.length > 0 ? r.id : nuid;
  const sig = typeof r.sig === 'string' ? r.sig : typeof r.type === 'string' ? r.type : '';
  const type = typeof r.type === 'string' && r.type.length > 0 ? r.type : sig;
  const fields =
    r.fields && typeof r.fields === 'object' && !Array.isArray(r.fields)
      ? (r.fields as Record<string, unknown>)
      : undefined;

  let boundary: CoreNodeBoundary | undefined;
  if (r.boundary && typeof r.boundary === 'object') {
    const rb = r.boundary as Record<string, unknown>;
    const state = (typeof rb.state === 'string' ? rb.state : 'open') as NodeContainmentState;
    const defs = defaultPermsForBoundaryState(state);
    const sealed = isSealedOrIsolatedState(state);
    const fieldSummary = typeof fields?.summary === 'string' ? fields.summary : '';
    const summaryDigest =
      typeof rb.summaryDigest === 'string' && rb.summaryDigest.length > 0
        ? rb.summaryDigest
        : !sealed && fieldSummary.length > 0
          ? fieldSummary.slice(0, 220)
          : undefined;
    boundary = {
      ...(rb as unknown as CoreNodeBoundary),
      state,
      epistemicPermMilli:
        typeof rb.epistemicPermMilli === 'number' ? rb.epistemicPermMilli : defs.epistemicPermMilli,
      causalPermMilli:
        typeof rb.causalPermMilli === 'number' ? rb.causalPermMilli : defs.causalPermMilli,
      kineticPermMilli:
        typeof rb.kineticPermMilli === 'number' ? rb.kineticPermMilli : defs.kineticPermMilli,
      physicalPermMilli:
        typeof rb.physicalPermMilli === 'number' ? rb.physicalPermMilli : defs.physicalPermMilli,
      clearance:
        (typeof rb.clearance === 'string' ? rb.clearance : sealed ? 'author-only' : 'public') as CoreNodeBoundary['clearance'],
      ...(summaryDigest !== undefined ? { summaryDigest } : {}),
    };
  }

  const hasContentRef = typeof fields?.contentRef === 'string' && fields.contentRef.length > 0;
  let content: string;
  if (typeof r.content === 'string') {
    content = r.content;
  } else if (hasContentRef) {
    content = '';
  } else {
    content =
      synthesizeStructuredCardContent({
        sig,
        type,
        fields: fields as CoreCardRecord['fields'],
        boundary,
      }) ?? '';
  }

  const hydrated: Record<string, unknown> = {
    ...r,
    id,
    nuid,
    sig,
    type,
    content,
  };
  if (boundary !== undefined) {
    hydrated.boundary = boundary;
  }
  return hydrated as unknown as CoreCardRecord;
}
