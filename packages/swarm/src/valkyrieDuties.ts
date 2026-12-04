// @target: /packages/swarm/src/valkyrieDuties.ts [new file] | @lang: typescript | @theory: Deterministic Multi-Agent Verification
// @intent: Give Rota, Sigrun, Brynhildr, Eir and Freya real, zero-LM duties for the CONtextacy concept pass: scout compound candidates, verify glosses, audit boundaries, repair once, arbitrate into staged proposals.

import { getDefaultYggdrasilLexicon } from '@workspace/core';
import {
  composeDeterministicCompoundGloss,
  extractCompoundConceptCandidates,
  isCircularCompoundGloss,
} from '@workspace/linguistics';

type ConceptLexicon = ReturnType<typeof getDefaultYggdrasilLexicon>;

export type ConceptDutyValkyrie = 'rota' | 'sigrun' | 'brynhildr' | 'eir' | 'freya' | 'skuld';

export interface ValkyrieDutyVerdict {
  valkyrie: ConceptDutyValkyrie;
  ok: boolean;
  reasons: string[];
  codes: string[];
  evidenceNuids?: string[];
}

export interface ConceptScoutText {
  text: string;
  sourceNuid?: string;
}

export interface ConceptProposal {
  phrase: string;
  lemma: string;
  modifier: string;
  head: string;
  components: string[];
  pattern: string;
  recurrence: number;
  sourceNuids: string[];
  sentence: string;
  gloss: string;
  hypernym: string;
  glossSource: 'offline-compositional' | 'needs-lm';
  verdicts: ValkyrieDutyVerdict[];
  status: 'candidate' | 'staged' | 'rejected';
}

export interface ConceptBoundaryContext {
  /** Cards the observer may not use as evidence (sealed, protected, system, hidden). */
  blockedSourceNuids?: ReadonlySet<string>;
  /** Lower-cased terms that appear only in hidden/author-only fields. */
  hiddenTerms?: ReadonlySet<string>;
}

export interface ConceptPassOptions extends ConceptBoundaryContext {
  lexicon?: ConceptLexicon;
  existingCardTitles?: Iterable<string>;
  maxProposals?: number;
  /** Eir holdover: approaches already tried and failed (`<lemma>:offline-gloss`). */
  failedApproaches?: ReadonlySet<string>;
}

export interface ConceptPassResult {
  staged: ConceptProposal[];
  rejected: ConceptProposal[];
  failedApproaches: string[];
  scannedTexts: number;
}

/** Rota: scout recurring compound candidates across texts. Zero LM calls. */
export function rotaScoutConcepts(
  texts: readonly ConceptScoutText[],
  options: Pick<ConceptPassOptions, 'lexicon' | 'existingCardTitles' | 'maxProposals'> = {},
): ConceptProposal[] {
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  const maxProposals = Math.max(1, options.maxProposals ?? 6);
  const titles: string[] = options.existingCardTitles ? Array.from(options.existingCardTitles) : [];
  const byLemma = new Map<string, ConceptProposal>();

  for (const item of texts) {
    const text = String(item?.text ?? '');
    if (!text.trim()) continue;
    const cands = extractCompoundConceptCandidates(text, {
      lexicon,
      maxCompounds: 3,
      includeKnown: false,
      existingCardTitles: titles,
    });
    for (const cand of cands) {
      const existing = byLemma.get(cand.lemma);
      if (existing) {
        existing.recurrence += 1;
        if (item.sourceNuid && !existing.sourceNuids.includes(item.sourceNuid)) {
          existing.sourceNuids.push(item.sourceNuid);
        }
        continue;
      }
      const composed = composeDeterministicCompoundGloss(
        { phrase: cand.phrase, modifier: cand.modifier, head: cand.head },
        lexicon,
      );
      byLemma.set(cand.lemma, {
        phrase: cand.phrase,
        lemma: cand.lemma,
        modifier: cand.modifier,
        head: cand.head,
        components: [...cand.components],
        pattern: cand.pattern,
        recurrence: 1,
        sourceNuids: item.sourceNuid ? [item.sourceNuid] : [],
        sentence: cand.sentence,
        gloss: composed.definition,
        hypernym: composed.hypernym,
        glossSource: 'offline-compositional',
        verdicts: [],
        status: 'candidate',
      });
    }
  }

  const out = Array.from(byLemma.values()).sort(
    (a, b) => b.recurrence - a.recurrence || (a.lemma < b.lemma ? -1 : a.lemma > b.lemma ? 1 : 0),
  );
  for (const p of out) {
    p.verdicts.push({
      valkyrie: 'rota',
      ok: true,
      reasons: [`seen in ${p.recurrence} text(s)`],
      codes: [],
      ...(p.sourceNuids.length > 0 ? { evidenceNuids: [...p.sourceNuids] } : {}),
    });
  }
  return out.slice(0, maxProposals);
}

const GLOSS_TEMPLATE_WORDS = new Set([
  'involving', 'centered', 'the', 'of', 'on', 'in', 'to', 'for', 'with', 'and', 'or',
  'is', 'are', 'by', 'as', 'that', 'which', 'one', 'another', 'kind', 'type',
]);

/** A gloss is informative only if component glosses add at least 3 distinct words beyond the template and components. */
function hasInformativeGloss(p: ConceptProposal): boolean {
  const comp = new Set<string>();
  for (const c of p.components) {
    const lc = c.toLowerCase();
    comp.add(lc);
    comp.add(`${lc}s`);
    comp.add(`${lc}es`);
  }
  const uniq = new Set<string>();
  for (const tok of p.gloss.toLowerCase().split(/[^a-z]+/)) {
    if (tok.length < 3 || GLOSS_TEMPLATE_WORDS.has(tok) || comp.has(tok)) continue;
    uniq.add(tok);
  }
  return uniq.size >= 3;
}

/** Sigrun: symbolic verification of a proposed compound and its offline gloss. */
export function sigrunVerifyConcept(
  p: ConceptProposal,
  lexicon: ConceptLexicon = getDefaultYggdrasilLexicon(),
): ValkyrieDutyVerdict {
  const reasons: string[] = [];
  const codes: string[] = [];
  for (const comp of p.components) {
    if (!lexicon.lookupWordProfile(comp)) {
      if (!codes.includes('unknown_component')) codes.push('unknown_component');
      reasons.push(`component "${comp}" is not in Yggdrasil yet - learn the word first`);
    }
  }
  if (p.hypernym === p.lemma) {
    codes.push('self_hypernym');
    reasons.push('hypernym equals the compound itself');
  }
  if (
    codes.length === 0 &&
    (isCircularCompoundGloss(p.phrase, p.components, p.gloss) || !hasInformativeGloss(p))
  ) {
    codes.push('circular_gloss');
    reasons.push('offline gloss only restates its own components');
  }
  return {
    valkyrie: 'sigrun',
    ok: codes.length === 0,
    reasons: codes.length === 0 ? ['gloss is non-circular and every component resolves'] : reasons,
    codes,
  };
}

/** Brynhildr: Heimdall-style audit of evidence sources and hidden-term leakage. */
export function brynhildrAuditConcept(
  p: ConceptProposal,
  ctx: ConceptBoundaryContext = {},
): ValkyrieDutyVerdict {
  const blocked = ctx.blockedSourceNuids ?? new Set<string>();
  const hidden = ctx.hiddenTerms ?? new Set<string>();
  const codes: string[] = [];
  const reasons: string[] = [];

  const allowedSources = p.sourceNuids.filter((n) => !blocked.has(n));
  const unsourcedEvidence = p.recurrence - p.sourceNuids.length;
  if (p.sourceNuids.length > 0 && allowedSources.length === 0 && unsourcedEvidence <= 0) {
    codes.push('sealed_source');
    reasons.push('every source card is sealed, protected or not visible to this observer');
  }

  const leakTokens = new Set<string>(p.components.map((c) => c.toLowerCase()));
  for (const tok of p.gloss.toLowerCase().split(/[^a-z]+/)) {
    if (tok.length >= 3) leakTokens.add(tok);
  }
  for (const tok of leakTokens) {
    if (hidden.has(tok)) {
      codes.push('hidden_term_leak');
      reasons.push(`"${tok}" is only present in hidden fields`);
      break;
    }
  }

  return {
    valkyrie: 'brynhildr',
    ok: codes.length === 0,
    reasons: codes.length === 0 ? ['no sealed sources or hidden-term leaks'] : reasons,
    codes,
    evidenceNuids: allowedSources,
  };
}

/**
 * Eir: one repair attempt. A circular offline gloss cannot be fixed offline, so the
 * pivot is to defer the gloss to an LM-assisted pass at apply time. Holdover prevents
 * retrying the same failed approach.
 */
export function eirRepairConcept(
  p: ConceptProposal,
  sigrun: ValkyrieDutyVerdict,
  failedApproaches: ReadonlySet<string>,
): { proposal: ConceptProposal; failedApproachKey: string } | null {
  const onlyCircular = sigrun.codes.length === 1 && sigrun.codes[0] === 'circular_gloss';
  const key = `${p.lemma}:offline-gloss`;
  if (!onlyCircular || failedApproaches.has(key)) return null;
  return {
    failedApproachKey: key,
    proposal: {
      ...p,
      glossSource: 'needs-lm',
      verdicts: [
        ...p.verdicts,
        {
          valkyrie: 'eir',
          ok: true,
          reasons: ['offline gloss was circular; pivoting to an LM-assisted gloss when applied'],
          codes: ['pivot_needs_lm'],
        },
      ],
    },
  };
}

/** Freya: arbitrate verdicts into staged vs rejected. Never writes canon. */
export function freyaArbitrateConcepts(proposals: readonly ConceptProposal[]): {
  staged: ConceptProposal[];
  rejected: ConceptProposal[];
} {
  const staged: ConceptProposal[] = [];
  const rejected: ConceptProposal[] = [];
  for (const p of proposals) {
    const failed = p.verdicts.find((v) => !v.ok);
    const bryn = p.verdicts.find((v) => v.valkyrie === 'brynhildr');
    const sourceNuids = bryn?.evidenceNuids ?? p.sourceNuids;
    const next: ConceptProposal = {
      ...p,
      sourceNuids,
      status: failed ? 'rejected' : 'staged',
      verdicts: [
        ...p.verdicts,
        {
          valkyrie: 'freya',
          ok: !failed,
          reasons: failed
            ? [`rejected: ${failed.valkyrie} - ${failed.reasons.join('; ')}`]
            : [`staged for apply (${p.glossSource})`],
          codes: [],
        },
      ],
    };
    (failed ? rejected : staged).push(next);
  }
  return { staged, rejected };
}

/** Runs Rota -> Sigrun -> (Eir) -> Brynhildr -> Freya. Pure and deterministic. */
export function runConceptPass(
  texts: readonly ConceptScoutText[],
  options: ConceptPassOptions = {},
): ConceptPassResult {
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  const failed = new Set<string>(options.failedApproaches ?? []);
  const scouted = rotaScoutConcepts(texts, {
    lexicon,
    ...(options.existingCardTitles ? { existingCardTitles: options.existingCardTitles } : {}),
    ...(options.maxProposals ? { maxProposals: options.maxProposals } : {}),
  });

  const judged: ConceptProposal[] = [];
  for (const cand of scouted) {
    const sig = sigrunVerifyConcept(cand, lexicon);
    let current: ConceptProposal = { ...cand, verdicts: [...cand.verdicts, sig] };
    if (!sig.ok) {
      const repaired = eirRepairConcept(current, sig, failed);
      if (repaired) {
        failed.add(repaired.failedApproachKey);
        // Sigrun's circular-gloss failure is superseded by Eir's LM-deferral pivot.
        current = {
          ...repaired.proposal,
          verdicts: repaired.proposal.verdicts.filter((v) => v !== sig),
        };
      }
    }
    const bryn = brynhildrAuditConcept(current, options);
    current = { ...current, verdicts: [...current.verdicts, bryn] };
    judged.push(current);
  }

  const { staged, rejected } = freyaArbitrateConcepts(judged);
  return {
    staged,
    rejected,
    failedApproaches: Array.from(failed),
    scannedTexts: texts.length,
  };
}
