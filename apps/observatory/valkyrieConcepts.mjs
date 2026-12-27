// @target: /apps/observatory/valkyrieConcepts.mjs [new file] | @lang: javascript | @theory: Deterministic Multi-Agent Staging
// @intent: Run the Valkyrie CONtextacy concept pass (Rota, Sigrun, Eir, Brynhildr, Freya) over bounded chat/card text and stage proposals. Staging never writes canon; apply commits under one undoable batchId.

import { runConceptPass } from '../../packages/swarm/dist/index.js';

const MAX_SCAN_CARDS = 80;
const MAX_CARD_CHARS = 1500;
const MAX_USER_TURNS = 12;
const MAX_HIDDEN_TERMS = 400;
const MAX_STAGED = 6;
const MAX_REJECTED_SHOWN = 12;

export function ensureConceptState(state) {
  if (!state.stagedConceptProposals) state.stagedConceptProposals = new Map();
  if (!state.rejectedConceptProposals) state.rejectedConceptProposals = [];
  if (!state.dismissedConceptLemmas) state.dismissedConceptLemmas = new Set();
  if (!state.conceptPass) {
    state.conceptPass = { signature: '', failedApproaches: new Set(), runs: 0, lastStagedCount: 0 };
  }
  return state;
}

function normalizeConceptRef(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

export function collectConceptScoutInputs({ state, world, chatSession, observer, role, isSystemProtectedCard, isLexicalConceptCard }) {
  const turns = chatSession.list();
  const userTurns = turns.filter((t) => t.role === 'user').slice(-MAX_USER_TURNS);
  const texts = userTurns.map((t) => ({ text: String(t.text ?? '') }));

  const visibleSet = new Set(
    state.engine.queries.card.list({ worldId: 'default', observer, role, actingForCreator: role === 'creator' }).map((c) => c.nuid),
  );
  const blockedSourceNuids = new Set();
  const hiddenTerms = new Set();
  const existingCardTitles = [];
  let scanned = 0;

  for (const card of world.cards.values()) {
    if (!card || card.deleted) continue;
    if (isLexicalConceptCard(card)) continue;
    if (card.title) existingCardTitles.push(card.title);
    if (isSystemProtectedCard(card)) continue;

    if (card.fieldMeta && card.fields) {
      for (const [key, meta] of Object.entries(card.fieldMeta)) {
        if (meta?.visibility !== 'hidden' && meta?.visibility !== 'author-only') continue;
        for (const tok of String(card.fields[key] ?? '').toLowerCase().split(/[^a-z]+/)) {
          if (tok.length >= 4 && hiddenTerms.size < MAX_HIDDEN_TERMS) hiddenTerms.add(tok);
        }
      }
    }

    if (scanned >= MAX_SCAN_CARDS || !card.content) continue;
    scanned += 1;
    const boundaryState = card.boundary?.state;
    if (!visibleSet.has(card.nuid) || boundaryState === 'sealed' || boundaryState === 'isolated') {
      blockedSourceNuids.add(card.nuid);
    }
    texts.push({ text: String(card.content).slice(0, MAX_CARD_CHARS), sourceNuid: card.nuid });
  }

  const lastTurn = turns.length > 0 ? turns[turns.length - 1] : null;
  const signature = `${userTurns.length}|${lastTurn?.id ?? ''}|${world.changes?.length ?? 0}|${scanned}`;
  return { texts, blockedSourceNuids, hiddenTerms, existingCardTitles, signature };
}

/** Stages proposals only. Never mutates the vault or lexicon. */
export function runValkyrieConceptPass(ctx, { force = false } = {}) {
  const { state, lexicon, recordTrace } = ctx;
  ensureConceptState(state);
  const inputs = collectConceptScoutInputs(ctx);
  if (!force && inputs.signature === state.conceptPass.signature) {
    return { ran: false, reason: 'unchanged', staged: state.stagedConceptProposals.size };
  }

  const result = runConceptPass(inputs.texts, {
    lexicon,
    existingCardTitles: inputs.existingCardTitles,
    blockedSourceNuids: inputs.blockedSourceNuids,
    hiddenTerms: inputs.hiddenTerms,
    failedApproaches: state.conceptPass.failedApproaches,
    maxProposals: MAX_STAGED,
  });

  const dismissed = state.dismissedConceptLemmas;
  const staged = result.staged.filter((p) => !dismissed.has(p.lemma));
  state.stagedConceptProposals = new Map(staged.map((p) => [p.lemma, p]));
  state.rejectedConceptProposals = result.rejected
    .filter((p) => !dismissed.has(p.lemma))
    .slice(0, MAX_REJECTED_SHOWN);
  for (const key of result.failedApproaches) state.conceptPass.failedApproaches.add(key);
  state.conceptPass.signature = inputs.signature;
  state.conceptPass.runs += 1;

  if (staged.length !== state.conceptPass.lastStagedCount && typeof recordTrace === 'function') {
    recordTrace(
      'Valkyrie Concepts',
      'staged',
      `Concept pass staged ${staged.length} proposal(s), rejected ${state.rejectedConceptProposals.length} (0 LM calls).`,
    );
  }
  state.conceptPass.lastStagedCount = staged.length;
  return {
    ran: true,
    reason: 'ok',
    staged: staged.length,
    rejected: state.rejectedConceptProposals.length,
    scannedTexts: result.scannedTexts,
  };
}

export function listConceptProposals(state) {
  ensureConceptState(state);
  return {
    staged: Array.from(state.stagedConceptProposals.values()),
    rejected: state.rejectedConceptProposals.slice(),
    runs: state.conceptPass.runs,
  };
}

export function dismissConceptProposals(state, target = null) {
  ensureConceptState(state);
  const ref = target ? normalizeConceptRef(target) : null;
  const dismissed = [];
  for (const [lemma, p] of Array.from(state.stagedConceptProposals.entries())) {
    if (ref && lemma !== ref && normalizeConceptRef(p.phrase) !== ref) continue;
    state.dismissedConceptLemmas.add(lemma);
    state.stagedConceptProposals.delete(lemma);
    dismissed.push(p.phrase);
  }
  return dismissed;
}

/**
 * Commits staged proposals via learnCompoundConceptLoop (deterministic offline compose by default,
 * LM-assisted only for Eir-deferred glosses and only when a loopback endpoint is supplied).
 * Vault cards and links share one undoable batchId. Lexicon entries are not part of that batch.
 */
export async function applyConceptProposals(ctx, { target = null, loopback = null } = {}) {
  const { state, lexicon, observer, learnCompoundConceptLoop, materializeConceptCardIntoVault, appendRefineryRecord, syncWorldAndPersist, recordTrace } = ctx;
  ensureConceptState(state);
  const ref = target ? normalizeConceptRef(target) : null;
  const targets = Array.from(state.stagedConceptProposals.values()).filter(
    (p) => !ref || p.lemma === ref || normalizeConceptRef(p.phrase) === ref,
  );
  const batchId = `concept-pass-${Date.now().toString(36)}`;
  const applied = [];
  const skipped = [];

  for (const p of targets) {
    const needsLm = p.glossSource === 'needs-lm';
    if (needsLm && !loopback?.endpointUrl) {
      skipped.push({ phrase: p.phrase, reason: 'needs an LM-assisted gloss; connect the local LM and retry' });
      continue;
    }
    const cand = {
      phrase: p.phrase,
      lemma: p.lemma,
      modifier: p.modifier,
      head: p.head,
      components: p.components,
      pattern: p.pattern,
      sentence: p.sentence,
      alreadyKnown: false,
    };
    const res = await learnCompoundConceptLoop(cand, {
      contextProse: p.sentence,
      allowOfflineCompose: !needsLm,
      ...(needsLm
        ? {
            endpointUrl: loopback.endpointUrl,
            modelName: loopback.modelName,
            apiFormat: loopback.apiFormat,
            timeoutMs: 15_000,
            maxRetries: 1,
          }
        : {}),
    });
    if ((res.status === 'composed_offline' || res.status === 'learned_and_committed') && res.synsetId) {
      const syn = lexicon.getSynset(res.synsetId);
      const cardNuid = syn ? materializeConceptCardIntoVault(syn, { actor: observer, lexicon, batchId }) : null;
      if (res.sftRecord) appendRefineryRecord(res.sftRecord);
      state.stagedConceptProposals.delete(p.lemma);
      applied.push({ phrase: p.phrase, lemma: p.lemma, cardNuid, definition: res.definition ?? '', mode: res.mode });
    } else {
      skipped.push({ phrase: p.phrase, reason: res.violations?.join('; ') || res.errorReason || res.status });
    }
  }

  if (applied.length > 0) {
    state.mergedBatches.push(batchId);
    syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: true });
    recordTrace(
      'Valkyrie Concepts',
      'applied',
      `Applied ${applied.length} concept(s): ${applied.map((a) => a.phrase).join(', ')} [batch=${batchId}].`,
    );
  }
  return { applied, skipped, batchId: applied.length > 0 ? batchId : null };
}
