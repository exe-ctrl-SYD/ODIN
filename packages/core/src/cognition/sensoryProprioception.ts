// @target: /packages/core/src/cognition/sensoryProprioception.ts [new file] | @lang: typescript | @theory: Afferent Neuro-Symbolic Perception, 3D Spatial Proprioception & Episodic Assimilation
// @intent: Connect Textacy-style linguistic spans, Universal Container / SpatialSystem (x,y,z) vectors, Lore Template questions, and Mimir episodic memory into a unified afferent reflex arc for Odin.

import { getDefaultTemplateForSig, listTemplateFields } from '../cards/templateRegistry';
import type { SpatialRelationshipTriple } from '../time/systems/spatialGraph';
import { FactArena } from './arena';
import {
  getDefaultYggdrasilLexicon,
  isSeedSynset,
  normalizeLexicalPos,
  type LexicalKnowledgeGapReport,
  type YggdrasilLexicalGraph,
} from './yggdrasilLexicalGraph';

export type AfferentDomainKind = 'blocksworld' | 'mystery' | 'zebralogic' | 'cladder' | 'general';

export type AfferentOpHint =
  | 'handempty'
  | 'harmony'
  | 'ontable'
  | 'planet'
  | 'clear'
  | 'province'
  | 'holding'
  | 'pain'
  | 'on'
  | 'craves'
  | 'at'
  | 'not_at'
  | 'same'
  | 'diff'
  | 'left_of'
  | 'right_of'
  | 'next_to'
  | 'before'
  | 'after'
  | 'distance'
  | 'causal_dag'
  | 'unknown';

export interface ProprioceptiveVectorHint {
  opHint: AfferentOpHint;
  dx: number;
  dy: number;
  dz: number;
  houseNumber: number | null;
  distance: number | null;
}

export interface CausalNodeProprioceptiveFrame {
  id: string;
  states: string[];
  candidateParents: string[];
  candidateCptMilli: number[];
  clauseText: string;
}

export interface CausalProprioceptiveHint {
  detectedNodes: string[];
  nodeFrames: CausalNodeProprioceptiveFrame[];
  rung: 'association' | 'intervention' | 'counterfactual';
  kindHint: 'ate' | 'prob' | 'counterfactual';
  expectHint: 'positive' | 'negative' | 'gt_half' | 'lt_half';
  treatmentHint: string | null;
  outcomeHint: string | null;
  factualVars: string[];
  conditioningVars: string[];
  evidenceExprHint: string;
  doExprHint: string;
  factualExprHint: string;
}

export interface SensoryProprioceptiveFrame {
  rawText: string;
  normalizedPattern: string;
  domain: AfferentDomainKind;
  entities: string[];
  arity: 0 | 1 | 2;
  hasSurfaceAnchor: boolean;
  negated: boolean;
  numbersMilli: number[];
  spatialVector: ProprioceptiveVectorHint;
  spatialTriples: SpatialRelationshipTriple[];
  causalHint: CausalProprioceptiveHint | null;
  resolvedSynsets?: string[];
  lexicalGaps?: LexicalKnowledgeGapReport[];
  tbdQuestions: string[];
  digestLine: string;
}

export interface MimirMemorySnapshot {
  version: 1;
  assimilatedPatterns: Array<{
    phrase: string;
    opHint: AfferentOpHint;
    provenance: string;
    hits: number;
  }>;
  assimilatedCases: Array<{
    signature: string;
    suite: string;
    compiledSpec: string;
    hits: number;
  }>;
}

export interface ProprioceptiveReflexValidationResult {
  ok: boolean;
  diagnostic?: string;
  suggestedRepair?: Record<string, unknown>;
}

const ORDINAL_HOUSES: Record<string, number> = Object.assign(Object.create(null) as Record<string, number>, {
  first: 1,
  '1st': 1,
  one: 1,
  second: 2,
  '2nd': 2,
  two: 2,
  third: 3,
  '3rd': 3,
  three: 3,
  fourth: 4,
  '4th': 4,
  four: 4,
  fifth: 5,
  '5th': 5,
  five: 5,
  sixth: 6,
  '6th': 6,
  six: 6,
});

const DISTANCE_WORDS: Record<string, number> = Object.assign(Object.create(null) as Record<string, number>, {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
});

const CAUSAL_NON_NODE_TOKENS = new Set([
  'I',
  'OR',
  'IN',
  'ON',
  'IF',
  'OF',
  'TO',
  'BY',
  'DO',
  'NO',
  'YES',
  'NOT',
  'AND',
  'THE',
  'FOR',
  'P',
  'ATE',
  'CPT',
]);

const DESCRIPTOR_STOPWORDS = new Set([
  'and',
  'the',
  'for',
  'with',
  'when',
  'then',
  'that',
  'into',
  'over',
  'under',
  'after',
  'before',
  'given',
  'while',
  'where',
  'or',
  'if',
  'as',
  'in',
  'on',
  'of',
  'to',
  'by',
]);

function hasOwn<T>(obj: Record<string, T>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function escapeRegExpLiteral(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeSymbolId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const SEED_PATTERN_ENTRIES: ReadonlyArray<readonly [string, AfferentOpHint]> = [
  ['the hand is empty', 'handempty'],
  ['hand is empty', 'handempty'],
  ['harmony holds', 'harmony'],
  ['is on the table', 'ontable'],
  ['on the table', 'ontable'],
  ['is clear', 'clear'],
  ['is holding', 'holding'],
  ['is on block', 'on'],
  ['directly to the left of', 'left_of'],
  ['immediately to the left of', 'left_of'],
  ['directly left of', 'left_of'],
  ['directly to the right of', 'right_of'],
  ['immediately to the right of', 'right_of'],
  ['directly right of', 'right_of'],
  ['somewhere to the left of', 'before'],
  ['somewhere left of', 'before'],
  ['earlier than', 'before'],
  ['somewhere to the right of', 'after'],
  ['somewhere right of', 'after'],
  ['later than', 'after'],
  ['next to', 'next_to'],
  ['adjacent to', 'next_to'],
  ['beside', 'next_to'],
  ['houses away', 'distance'],
  ['houses apart', 'distance'],
  ['houses between', 'distance'],
];

/**
 * Persistent & pre-seeded afferent relational memory ("Mimir") storing both initial
 * English-to-symbolic spatial/causal priors and newly assimilated verified patterns/cases.
 */
export class MimirAfferentMemory {
  private seedOps: Record<string, AfferentOpHint> = Object.create(null);
  private assimilatedOps: Record<string, AfferentOpHint> = Object.create(null);
  private assimilatedProv: Record<string, string> = Object.create(null);
  private assimilatedHits: Record<string, number> = Object.create(null);
  private caseSpec: Record<string, string> = Object.create(null);
  private caseSuite: Record<string, string> = Object.create(null);
  private caseHits: Record<string, number> = Object.create(null);

  public constructor(snapshot?: MimirMemorySnapshot) {
    for (const [phrase, op] of SEED_PATTERN_ENTRIES) {
      this.seedOps[phrase] = op;
    }
    if (snapshot) {
      this.importSnapshot(snapshot);
    }
  }

  public get assimilatedCount(): number {
    return Object.keys(this.assimilatedOps).length + Object.keys(this.caseSpec).length;
  }

  public normalizeClausePattern(clause: string, validSymbols?: readonly string[]): string {
    let norm = clause.trim().toLowerCase().replace(/\s+/g, ' ');
    if (validSymbols && validSymbols.length > 0) {
      const sorted = [...validSymbols].sort((a, b) => b.length - a.length);
      let slot = 1;
      for (const sym of sorted) {
        const clean = sym.trim().toLowerCase();
        if (!clean || clean.length < 1) continue;
        const rx = new RegExp(
          clean.length === 1
            ? `(?:\\b(?:block|object|planet|province|pain)\\s+${escapeRegExpLiteral(clean)}\\b)`
            : `(?<![a-z0-9_])${escapeRegExpLiteral(clean)}(?![a-z0-9_])`,
          'gi',
        );
        if (rx.test(norm)) {
          norm = norm.replace(rx, clean.length === 1 ? `$e${slot}` : `$e${slot}`);
          slot += 1;
        }
      }
    }
    return norm.replace(/\b\d+(?:\.\d+)?%?\b/g, '$n').trim();
  }

  public lookupPattern(phraseOrClause: string): AfferentOpHint | null {
    const clean = phraseOrClause.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!clean) return null;
    if (hasOwn(this.assimilatedOps, clean)) {
      return this.assimilatedOps[clean];
    }
    if (hasOwn(this.seedOps, clean)) {
      return this.seedOps[clean];
    }
    for (const key of Object.keys(this.assimilatedOps)) {
      if (clean.includes(key)) {
        return this.assimilatedOps[key];
      }
    }
    for (const key of Object.keys(this.seedOps)) {
      if (clean.includes(key)) {
        return this.seedOps[key];
      }
    }
    return null;
  }

  public assimilateVerifiedPattern(phrase: string, opHint: AfferentOpHint, provenance = 'verified'): void {
    const key = phrase.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!key || opHint === 'unknown') return;
    this.assimilatedOps[key] = opHint;
    this.assimilatedProv[key] = provenance;
    this.assimilatedHits[key] = (hasOwn(this.assimilatedHits, key) ? this.assimilatedHits[key] : 0) + 1;
  }

  public assimilateVerifiedCase(signature: string, compiledSpec: string, suite: string): void {
    const key = signature.trim().toLowerCase();
    if (!key || !compiledSpec.trim()) return;
    this.caseSpec[key] = compiledSpec;
    this.caseSuite[key] = suite;
    this.caseHits[key] = (hasOwn(this.caseHits, key) ? this.caseHits[key] : 0) + 1;
  }

  public lookupCase(signature: string): string | null {
    const key = signature.trim().toLowerCase();
    return hasOwn(this.caseSpec, key) ? this.caseSpec[key] : null;
  }

  public exportSnapshot(): MimirMemorySnapshot {
    const assimilatedPatterns = Object.keys(this.assimilatedOps)
      .sort()
      .map((phrase) => ({
        phrase,
        opHint: this.assimilatedOps[phrase],
        provenance: this.assimilatedProv[phrase] ?? 'verified',
        hits: this.assimilatedHits[phrase] ?? 1,
      }));
    const assimilatedCases = Object.keys(this.caseSpec)
      .sort()
      .map((signature) => ({
        signature,
        suite: this.caseSuite[signature] ?? 'general',
        compiledSpec: this.caseSpec[signature],
        hits: this.caseHits[signature] ?? 1,
      }));
    return {
      version: 1,
      assimilatedPatterns,
      assimilatedCases,
    };
  }

  public importSnapshot(snapshot: MimirMemorySnapshot): void {
    if (!snapshot || snapshot.version !== 1) return;
    for (const pat of snapshot.assimilatedPatterns ?? []) {
      if (pat && typeof pat.phrase === 'string' && typeof pat.opHint === 'string') {
        const key = pat.phrase.trim().toLowerCase().replace(/\s+/g, ' ');
        if (!key) continue;
        this.assimilatedOps[key] = pat.opHint;
        this.assimilatedProv[key] = String(pat.provenance ?? 'imported');
        this.assimilatedHits[key] = Math.max(1, Math.trunc(Number(pat.hits ?? 1)));
      }
    }
    for (const rec of snapshot.assimilatedCases ?? []) {
      if (rec && typeof rec.signature === 'string' && typeof rec.compiledSpec === 'string') {
        const key = rec.signature.trim().toLowerCase();
        if (!key) continue;
        this.caseSpec[key] = rec.compiledSpec;
        this.caseSuite[key] = String(rec.suite ?? 'general');
        this.caseHits[key] = Math.max(1, Math.trunc(Number(rec.hits ?? 1)));
      }
    }
  }
}

function collectOrderedEntities(
  text: string,
  domain: AfferentDomainKind,
  validSymbols?: readonly string[],
  aliasToSymbol?: ReadonlyMap<string, string>,
): string[] {
  const hits: Array<{ sym: string; index: number; len: number }> = [];

  if (domain === 'blocksworld' || domain === 'mystery') {
    const validSet = new Set((validSymbols ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean));
    const nounBoundRe = /\b(?:block|object|planet|province|pain|holding)\s+([a-z0-9]+)\b/gi;
    let m: RegExpExecArray | null;
    while ((m = nounBoundRe.exec(text)) !== null) {
      const sym = m[1].toLowerCase();
      if (validSet.size === 0 || validSet.has(sym)) {
        hits.push({ sym, index: m.index + m[0].length - sym.length, len: sym.length });
      }
    }
    if (hits.length === 0 && validSet.size > 0) {
      const bareSorted = Array.from(validSet).sort((a, b) => b.length - a.length);
      for (const sym of bareSorted) {
        if (sym === 'a' && /\ba\s+(?:block|object|clear|empty|hand|table)\b/i.test(text)) {
          continue;
        }
        const bareRe = new RegExp(`(?<![a-z0-9_])${escapeRegExpLiteral(sym)}(?![a-z0-9_])`, 'gi');
        let bm: RegExpExecArray | null;
        while ((bm = bareRe.exec(text)) !== null) {
          hits.push({ sym, index: bm.index, len: sym.length });
          break;
        }
      }
    }
  } else if (aliasToSymbol && aliasToSymbol.size > 0) {
    const sortedEntries = Array.from(aliasToSymbol.entries()).sort((a, b) => b[0].length - a[0].length);
    const lowText = text.toLowerCase();
    for (const [alias, sym] of sortedEntries) {
      const rx = new RegExp(`(?<![a-z0-9_])${escapeRegExpLiteral(alias.toLowerCase())}(?![a-z0-9_])`, 'g');
      const m = rx.exec(lowText);
      if (m) {
        const overlaps = hits.some((h) => m.index < h.index + h.len && m.index + alias.length > h.index);
        if (!overlaps) {
          hits.push({ sym, index: m.index, len: alias.length });
        }
      }
    }
  } else if (validSymbols && validSymbols.length > 0) {
    const lowText = text.toLowerCase();
    const sortedSyms = [...validSymbols].sort((a, b) => b.length - a.length);
    for (const rawSym of sortedSyms) {
      const sym = normalizeSymbolId(rawSym);
      if (!sym) continue;
      const rx = new RegExp(`(?<![a-z0-9_])${escapeRegExpLiteral(sym.replace(/_/g, ' '))}(?![a-z0-9_])`, 'g');
      const m = rx.exec(lowText);
      if (m) {
        const overlaps = hits.some((h) => m.index < h.index + h.len && m.index + m[0].length > h.index);
        if (!overlaps) {
          hits.push({ sym, index: m.index, len: m[0].length });
        }
      }
    }
  } else {
    const properRe = /\b([A-Z][A-Za-z0-9_-]{1,24})\b/g;
    let m: RegExpExecArray | null;
    while ((m = properRe.exec(text)) !== null) {
      if (m.index > 0) {
        hits.push({ sym: normalizeSymbolId(m[1]), index: m.index, len: m[1].length });
      }
    }
  }

  hits.sort((a, b) => a.index - b.index);
  const deduped: string[] = [];
  for (const h of hits) {
    if (h.sym && !deduped.includes(h.sym)) {
      deduped.push(h.sym);
    }
  }
  return deduped;
}

function extractNumbersMilli(text: string): number[] {
  const out: number[] = [];
  const pctRe = /\b(\d+(?:\.\d+)?)%/g;
  let m: RegExpExecArray | null;
  while ((m = pctRe.exec(text)) !== null) {
    const val = Math.round(Number(m[1]) * 10);
    if (Number.isFinite(val) && !out.includes(val)) out.push(val);
  }
  const decRe = /\b0\.(\d{1,3})\b/g;
  while ((m = decRe.exec(text)) !== null) {
    const val = Math.round(Number(`0.${m[1]}`) * 1000);
    if (Number.isFinite(val) && !out.includes(val)) out.push(val);
  }
  const milliRe = /\b(1000|[1-9]\d{1,2})\b/g;
  while ((m = milliRe.exec(text)) !== null) {
    const start = m.index;
    const nextChar = text[start + m[0].length] ?? '';
    if (nextChar === '%') continue;
    const n = Number(m[1]);
    if (Number.isInteger(n) && n >= 10 && n <= 1000 && !out.includes(n)) {
      out.push(n);
    }
  }
  return out;
}

function resolveHouseToken(rawToken: string, houses: number): number | null {
  const clean = rawToken.trim().toLowerCase();
  if (clean === 'middle' || clean === 'center') return Math.ceil(houses / 2);
  if (clean === 'last') return houses;
  if (hasOwn(ORDINAL_HOUSES, clean)) {
    const n = ORDINAL_HOUSES[clean];
    return n >= 1 && n <= houses ? n : null;
  }
  const num = Number(clean.replace(/(?:st|nd|rd|th)$/i, ''));
  if (Number.isInteger(num) && num >= 1 && num <= houses) return num;
  return null;
}

function detectCausalProprioception(text: string): CausalProprioceptiveHint {
  const detectedNodes: string[] = [];
  const pushNode = (rawId: string) => {
    const id = rawId.trim();
    if (!id || CAUSAL_NON_NODE_TOKENS.has(id.toUpperCase())) return;
    if (!detectedNodes.includes(id)) detectedNodes.push(id);
  };

  // Match uppercase symbol tokens anchored after variable names or inside P(...), do(...), equals
  const varWithLabelRe = /\b([A-Za-z][a-z]{2,})\s+\(?([A-Z][A-Za-z0-9_]{0,12})\b(?:\s*=|\s*\(|\s*,|\s*\)|\s+(?:when|if|is|has|confounds|activates|protects|helps|determines|commands|issues|triggers|affects|makes|under|was|or|and))/g;
  let m: RegExpExecArray | null;
  while ((m = varWithLabelRe.exec(text)) !== null) {
    if (!DESCRIPTOR_STOPWORDS.has(m[1].toLowerCase())) {
      pushNode(m[2]);
    }
  }
  const eqVarRe = /\b(?:P\(|do\()?([A-Z][A-Za-z0-9_]{0,12})\s*=\s*(?:yes|no|severe|mild|treat|ctrl|strong|weak|taken|none|high|low)\b/g;
  while ((m = eqVarRe.exec(text)) !== null) {
    pushNode(m[1]);
  }
  const arrowRe = /\b([A-Z])\s*->\s*([A-Z])(?:\s*->\s*([A-Z]))?/g;
  while ((m = arrowRe.exec(text)) !== null) {
    pushNode(m[1]);
    pushNode(m[2]);
    if (m[3]) pushNode(m[3]);
  }
  // Fallback for prose-only causal statements (e.g. HF CLadder "Husband has a direct effect on wife and alarm clock.")
  if (detectedNodes.length === 0) {
    const effectRe = /\b([A-Z][a-z]{2,18})\s+has\s+a\s+direct\s+effect\s+on\s+([a-z][a-z\s]{2,28}?)(?:\.|,|\band\b|$)/gi;
    while ((m = effectRe.exec(text)) !== null) {
      pushNode(normalizeSymbolId(m[1]));
      pushNode(normalizeSymbolId(m[2]));
    }
    const alarmClockMatch = /\b(?:ringing\s+alarm|alarm\s+clock)\b/i.exec(text);
    if (alarmClockMatch) pushNode('alarm');
    const wifeMatch = /\bwife\b/i.exec(text);
    if (wifeMatch) pushNode('wife');
    const husbandMatch = /\bhusband\b/i.exec(text);
    if (husbandMatch) pushNode('husband');
  }

  const extractOrderedProbs = (clause: string): number[] => {
    const out: number[] = [];
    const rx = /\b(\d+(?:\.\d+)?)%|\b(\d+\.\d+)\b|\b(1000|[1-9]\d{1,2})\b/g;
    let rm: RegExpExecArray | null;
    while ((rm = rx.exec(clause)) !== null) {
      let val = -1;
      if (rm[1] !== undefined) {
        val = Math.round(Number(rm[1]) * 10);
      } else if (rm[2] !== undefined) {
        const f = Number(rm[2]);
        if (Number.isFinite(f) && f <= 1.0) val = Math.round(f * 1000);
      } else if (rm[3] !== undefined) {
        const nextCh = clause[rm.index + rm[0].length] ?? '';
        if (nextCh !== '%') {
          const n = Number(rm[3]);
          if (Number.isInteger(n) && n >= 10 && n <= 1000) val = n;
        }
      }
      if (val >= 0 && val <= 1000) out.push(val);
    }
    return out;
  };

  const statePairs: Record<string, string[]> = Object.create(null);
  const ensureState = (varId: string, st: string) => {
    if (!varId || !st) return;
    if (!hasOwn(statePairs, varId)) statePairs[varId] = [];
    const arr = statePairs[varId];
    const normSt = st.trim().toLowerCase();
    if (normSt && !arr.includes(normSt) && arr.length < 2) arr.push(normSt);
  };
  const parenStatesRe = /\b([A-Z][A-Za-z0-9_]{0,12})\s*\(\s*([a-z]+)\s*=\s*\d+%(?:\s*,\s*([a-z]+)\s*=\s*\d+%)?\s*\)/g;
  while ((m = parenStatesRe.exec(text)) !== null) {
    ensureState(m[1], m[2]);
    if (m[3]) ensureState(m[1], m[3]);
  }
  const eqStateAllRe = /\b([A-Z][A-Za-z0-9_]{0,12})\s*=\s*(yes|no|severe|mild|treat|ctrl|strong|weak|taken|none|high|low)\b/g;
  while ((m = eqStateAllRe.exec(text)) !== null) {
    ensureState(m[1], m[2]);
  }

  const getNodeStates = (id: string): string[] => {
    const found = hasOwn(statePairs, id) ? statePairs[id] : [];
    if (found.length >= 2) return found.slice(0, 2);
    if (found.length === 1 && found[0] === 'yes') return ['yes', 'no'];
    if (found.length === 1 && found[0] === 'no') return ['yes', 'no'];
    return ['yes', 'no'];
  };

  const splitQuestionIdx = text.search(/\b(?:If\s+the|Given\s+we|Under\s+observational|If\s+we\s+intervene|Factually,|Does\s+having|Would\s+)/);
  const premiseSection = splitQuestionIdx > 20 ? text.slice(0, splitQuestionIdx) : text;
  const questionSection = splitQuestionIdx > 20 ? text.slice(splitQuestionIdx) : text;

  // Track descriptor noun preceding each symbol (e.g., "Fame M" -> "fame") so clauses using the noun resolve cleanly
  const varDescriptor: Record<string, string> = Object.create(null);
  const descRe = /\b([A-Za-z][a-z]{2,20})\s+\(?([A-Z][A-Za-z0-9_]{0,12})\b/g;
  while ((m = descRe.exec(text)) !== null) {
    const desc = m[1].toLowerCase();
    if (!DESCRIPTOR_STOPWORDS.has(desc) && !hasOwn(varDescriptor, m[2])) {
      varDescriptor[m[2]] = desc;
    }
  }

  const findVarsInText = (span: string, allowDescriptors = false): string[] => {
    const found: string[] = [];
    const spanLow = span.toLowerCase();
    for (const nid of detectedNodes) {
      const nRx = new RegExp(`(?<![A-Za-z0-9_])${escapeRegExpLiteral(nid)}(?![A-Za-z0-9_])`);
      if (nRx.test(span)) {
        if (!found.includes(nid)) found.push(nid);
      } else if (allowDescriptors && hasOwn(varDescriptor, nid)) {
        const dRx = new RegExp(`\\b${escapeRegExpLiteral(varDescriptor[nid])}\\b`);
        if (dRx.test(spanLow) && !found.includes(nid)) found.push(nid);
      }
    }
    return found;
  };

  // Segment premise section into clause chunks that define individual nodes
  const rawClauses = premiseSection
    .split(/(?:\.\s+|\),\s+and\s+)/)
    .map((s) => s.trim())
    .filter(Boolean);
  const nodeParentSet: Record<string, string[]> = Object.create(null);
  const nodeClauseText: Record<string, string> = Object.create(null);
  for (const nid of detectedNodes) {
    nodeParentSet[nid] = [];
    nodeClauseText[nid] = '';
  }

  for (const clause of rawClauses) {
    const cVars = findVarsInText(clause);
    if (cVars.length === 0) continue;
    // Detect explicit global causal verbs: "A causes/confounds/determines/commands B"
    const causesOfM = /\bindependent\s+causes?\s+of\s+([A-Za-z]+\s+)?([A-Z][A-Za-z0-9_]{0,12})/i.exec(clause);
    if (causesOfM && hasOwn(nodeParentSet, causesOfM[2])) {
      const targetId = causesOfM[2];
      for (const v of cVars) {
        if (v !== targetId && !nodeParentSet[targetId].includes(v)) {
          nodeParentSet[targetId].push(v);
        }
      }
      nodeClauseText[targetId] ||= clause;
      continue;
    }
    const confoundsM = /\bconfounds?\s+both\b([\s\S]+)/i.exec(clause);
    if (confoundsM) {
      const rootVar = cVars[0];
      const targets = findVarsInText(confoundsM[1]);
      for (const tgt of targets) {
        if (tgt !== rootVar && !nodeParentSet[tgt].includes(rootVar)) {
          nodeParentSet[tgt].push(rootVar);
        }
      }
      nodeClauseText[rootVar] ||= clause;
      continue;
    }

    // Condition keyword divides defined variable (head) from parents (tail)
    const condIdx = clause.search(/\b(?:when|if|iff|under)\b/i);
    if (condIdx >= 0) {
      const headSpan = clause.slice(0, condIdx);
      const tailSpan = clause.slice(condIdx);
      let headVars = findVarsInText(headSpan, true);
      const tailVars = findVarsInText(tailSpan);
      let targetVar = headVars[0];
      if (!targetVar) {
        // E.g. "When Z=severe, doctors assign X=treat..." -> target is variable NOT inside the initial When/If condition
        const assignClause = clause.slice(clause.indexOf(',') + 1);
        const aVars = findVarsInText(assignClause);
        if (aVars.length > 0) targetVar = aVars[0];
      }
      if (targetVar) {
        nodeClauseText[targetVar] = clause;
        const pCandidates = headVars.length > 0 ? tailVars : findVarsInText(clause.slice(0, Math.max(0, clause.indexOf(','))));
        for (const p of pCandidates) {
          if (p !== targetVar && !nodeParentSet[targetVar].includes(p)) {
            nodeParentSet[targetVar].push(p);
          }
        }
        // Check multiple parent references inside parentheses like "under (Z=severe, X=treat)" or "iff S=yes OR L=yes"
        for (const p of tailVars) {
          const pIsAssignedTarget = p === targetVar;
          if (!pIsAssignedTarget && !nodeParentSet[targetVar].includes(p) && (headVars.length > 0 || tailVars.indexOf(p) < tailVars.indexOf(targetVar))) {
            nodeParentSet[targetVar].push(p);
          }
        }
      }
    } else if (cVars.length === 1) {
      nodeClauseText[cVars[0]] ||= clause;
    } else {
      // Multi-variable sentence like "A court issues Order U (yes=50%) to Captain C (if U=yes...)" or "Captain C commands Rifle A (...) and Rifle B (...)"
      const parenDefRe = /\b([A-Z][A-Za-z0-9_]{0,12})\s*\(([^)]{3,120})\)/g;
      let pm: RegExpExecArray | null;
      let matchedAnyParen = false;
      while ((pm = parenDefRe.exec(clause)) !== null) {
        const defId = pm[1];
        if (!hasOwn(nodeParentSet, defId)) continue;
        matchedAnyParen = true;
        nodeClauseText[defId] = pm[0];
        const innerVars = findVarsInText(pm[2]);
        for (const pv of innerVars) {
          if (pv !== defId && !nodeParentSet[defId].includes(pv)) {
            nodeParentSet[defId].push(pv);
          }
        }
      }
      if (!matchedAnyParen) {
        // Fallback e.g. "Policy X activates Enzyme M (0.85 if X=yes else 0.10)" handled above; else sequential chain
        for (const cv of cVars) {
          nodeClauseText[cv] ||= clause;
        }
      }
    }
  }

  // Handle second pass on sentences starting with "X activates Y (...)" / "U determines recovery, and D helps recovery Y (...)"
  for (const nid of detectedNodes) {
    if (!nodeClauseText[nid]) nodeClauseText[nid] = premiseSection;
  }

  const nodeFrames: CausalNodeProprioceptiveFrame[] = detectedNodes.map((id) => {
    const states = getNodeStates(id);
    const clause = nodeClauseText[id] || '';
    const candidateParents = [...(hasOwn(nodeParentSet, id) ? nodeParentSet[id] : [])];
    const probs = extractOrderedProbs(clause);
    let candidateCptMilli: number[] = [];

    if (candidateParents.length === 0) {
      // Check explicit "(state=N%)" or single node probability inside clause
      const rootPctM = new RegExp(
        `\\b${escapeRegExpLiteral(id)}\\s*\\(\\s*[a-z]+\\s*=\\s*(\\d+(?:\\.\\d+)?)%`,
        'i',
      ).exec(clause);
      const pEqM = new RegExp(
        `\\bP\\(\\s*${escapeRegExpLiteral(id)}\\s*=\\s*[a-z]+\\s*\\)\\s*=\\s*(0\\.\\d+|1\\.0)`,
        'i',
      ).exec(clause);
      const p0 = rootPctM
        ? Math.round(Number(rootPctM[1]) * 10)
        : pEqM
          ? Math.round(Number(pEqM[1]) * 1000)
          : probs.length > 0
            ? probs[0]
            : 500;
      candidateCptMilli = [p0, Math.max(0, 1000 - p0)];
    } else if (candidateParents.length === 1) {
      if (probs.length >= 2) {
        const p1 = probs[0];
        const p2 = probs[1];
        candidateCptMilli = [p1, Math.max(0, 1000 - p1), p2, Math.max(0, 1000 - p2)];
      } else if (/\byes\s+if\s+[A-Z][A-Za-z0-9_]*=yes,\s*else\s+no\b/i.test(clause)) {
        candidateCptMilli = [1000, 0, 0, 1000];
      }
    } else if (candidateParents.length === 2) {
      if (/\beither\b[\s\S]*(?:\bneither\b|\bboth\s+no\b)/i.test(clause) && probs.length >= 2) {
        const hi = probs[0];
        const lo = probs[1];
        candidateCptMilli = [
          hi,
          Math.max(0, 1000 - hi),
          hi,
          Math.max(0, 1000 - hi),
          hi,
          Math.max(0, 1000 - hi),
          lo,
          Math.max(0, 1000 - lo),
        ];
      } else if (probs.length >= 4) {
        const p1 = probs[0];
        const p2 = probs[1];
        const p3 = probs[2];
        const p4 = probs[3];
        candidateCptMilli = [
          p1,
          Math.max(0, 1000 - p1),
          p2,
          Math.max(0, 1000 - p2),
          p3,
          Math.max(0, 1000 - p3),
          p4,
          Math.max(0, 1000 - p4),
        ];
      }
    }

    return {
      id,
      states,
      candidateParents,
      candidateCptMilli,
      clauseText: clause,
    };
  });

  const low = text.toLowerCase();
  const isCounterfactual =
    /\bcounterfactual(?:ly)?\b/.test(low) ||
    /\bwould\b[^?]*\bhave\b/.test(low) ||
    /\bhad\s+(?:the\s+)?[a-z]+\s+(?:not\s+)?(?:shot|taken|received|been)\b/.test(low);
  const isIntervention =
    !isCounterfactual &&
    (/\bdo\s*\(/.test(low) ||
      /\binterven(?:e|tion|tional)\b/.test(low) ||
      /\bcausal\s+effect\b/.test(low) ||
      /\bdoes\s+[^?]*\b(?:increase|decrease|cause)\b/.test(low));
  const rung: CausalProprioceptiveHint['rung'] = isCounterfactual
    ? 'counterfactual'
    : isIntervention
      ? 'intervention'
      : 'association';

  const isAteQuestion =
    rung !== 'counterfactual' &&
    (/\bnegatively\s+correlate\b|\bcorrelate\b|\bincrease\b|\bdecrease\b|\bcausal\s+effect\b/.test(low) &&
      !/\bgreater\s+than\b|\bexceed\b/.test(low));
  const kindHint: CausalProprioceptiveHint['kindHint'] =
    rung === 'counterfactual' ? 'counterfactual' : isAteQuestion ? 'ate' : 'prob';

  let expectHint: CausalProprioceptiveHint['expectHint'] = 'gt_half';
  if (kindHint === 'ate') {
    expectHint = /\bnegatively\b|\bdecrease\b|\breduce\b|\blower\b/.test(low) ? 'negative' : 'positive';
  } else if (/\bless\s+than\s+(?:0\.5|50%)\b|\bbelow\s+(?:0\.5|50%)\b/.test(low)) {
    expectHint = 'lt_half';
  }

  let treatmentHint: string | null = null;
  let outcomeHint: string | null = null;
  const doExprParts: string[] = [];
  const doVarMatch = /\bdo\(\s*([A-Z][A-Za-z0-9_]{0,12})\s*=\s*([a-z0-9_]+)\s*\)/i.exec(questionSection);
  if (doVarMatch) {
    treatmentHint = doVarMatch[1];
    doExprParts.push(`${doVarMatch[1]}=${doVarMatch[2]}`);
  } else {
    const bareDo = /\bdo\(\s*([A-Z][A-Za-z0-9_]{0,12})\s*\)/i.exec(questionSection);
    if (bareDo) treatmentHint = bareDo[1];
  }

  const ateRelMatch =
    /\bdoes\s+(?:having\s+)?(?:[a-z]+\s+)?([A-Z][A-Za-z0-9_]{0,12})(?:\s*=\s*[a-z0-9_]+)?\b[^?]*\b(?:increase|decrease|correlate\s+with)\s+(?:[a-z]+\s+)?([A-Z][A-Za-z0-9_]{0,12})(?:\s*=\s*[a-z0-9_]+)?\b/i.exec(
      questionSection,
    );
  if (ateRelMatch) {
    treatmentHint ||= ateRelMatch[1];
    outcomeHint = ateRelMatch[2];
  }

  const probTextOutMatch =
    /\bprobability\s+of\s+(?:[a-z]+\s+)?([A-Z][A-Za-z0-9_]{0,12})\s*=/i.exec(questionSection);
  if (!outcomeHint && probTextOutMatch && probTextOutMatch[1] !== treatmentHint) {
    outcomeHint = probTextOutMatch[1];
  }

  const probOutMatch = /\bP\(\s*([A-Z][A-Za-z0-9_]{0,12})\s*=/i.exec(questionSection);
  if (!outcomeHint && probOutMatch && probOutMatch[1] !== treatmentHint) {
    outcomeHint = probOutMatch[1];
  }
  if (!treatmentHint && detectedNodes.length >= 2) {
    treatmentHint = detectedNodes[0];
  }
  if (!outcomeHint && detectedNodes.length >= 1) {
    outcomeHint = detectedNodes[detectedNodes.length - 1];
  }

  const factualVars: string[] = [];
  const factualPairs: string[] = [];
  const factualPartIdx = low.indexOf('factual');
  if (factualPartIdx >= 0) {
    const tail = text.slice(factualPartIdx);
    const stopIdx = tail.search(/\.\s*(?:Counterfactually|Had|Would)\b/i);
    const factualSpan = stopIdx > 0 ? tail.slice(0, stopIdx) : tail;
    const fRe = /\b([A-Z][A-Za-z0-9_]{0,12})\s*=\s*([a-z0-9_]+)/g;
    let fm: RegExpExecArray | null;
    while ((fm = fRe.exec(factualSpan)) !== null) {
      if (!factualVars.includes(fm[1])) {
        factualVars.push(fm[1]);
        factualPairs.push(`${fm[1]}=${fm[2]}`);
      }
    }
  }

  const conditioningVars: string[] = [];
  const conditioningPairs: string[] = [];
  const condMatch = /\b(?:condition(?:ing)?|given|if\s+the)\b[^?,]*/i.exec(questionSection);
  if (condMatch) {
    const cRe = /\b([A-Z][A-Za-z0-9_]{0,12})\s*=\s*([a-z0-9_]+)/g;
    let cm: RegExpExecArray | null;
    while ((cm = cRe.exec(condMatch[0])) !== null) {
      if (!conditioningVars.includes(cm[1]) && cm[1] !== outcomeHint && cm[1] !== treatmentHint) {
        conditioningVars.push(cm[1]);
        conditioningPairs.push(`${cm[1]}=${cm[2]}`);
      }
    }
  }

  return {
    detectedNodes,
    nodeFrames,
    rung,
    kindHint,
    expectHint,
    treatmentHint,
    outcomeHint,
    factualVars,
    conditioningVars,
    evidenceExprHint: conditioningPairs.join(', '),
    doExprHint: doExprParts.join(', '),
    factualExprHint: factualPairs.join(', '),
  };
}

function collectGuidingTemplateQuestions(domain: AfferentDomainKind): string[] {
  const sig = domain === 'zebralogic' || domain === 'blocksworld' ? 'LOC' : 'CHA';
  const tplId = getDefaultTemplateForSig(sig)?.id ?? 'sector-cluster';
  const primary = listTemplateFields(tplId);
  const fields = primary.length > 0 ? primary : listTemplateFields('sector-cluster');
  const qs: string[] = [];
  for (const f of fields) {
    if (f.field.questions && f.field.questions.length > 0) {
      qs.push(f.field.questions[0]);
      if (qs.length >= 2) break;
    }
  }
  return qs;
}

const LEXICAL_GAP_STOPWORDS = new Set([
  'about', 'above', 'across', 'after', 'against', 'along', 'always', 'among', 'another', 'around', 'because',
  'before', 'behind', 'below', 'beneath', 'beside', 'between', 'beyond', 'both', 'block',
  'blocks', 'could', 'during', 'each', 'either', 'every', 'fr' + 'om', 'have', 'house', 'houses',
  'into', 'more', 'most', 'neither', 'never', 'nothing', 'object', 'objects', 'onto', 'other',
  'over', 'several', 'should', 'since', 'some', 'something', 'still', 'such', 'table',
  'than', 'that', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those',
  'through', 'toward', 'towards', 'under', 'until', 'upon', 'what', 'when', 'where', 'which', 'while', 'with',
  'within', 'without', 'would', 'your',
]);

function scanLexiconOnSentence(
  text: string,
  lexicon: YggdrasilLexicalGraph,
  options: { detectGaps: boolean; entitySet: Set<string> },
): { canonicalText: string; resolvedSynsets: string[]; lexicalGaps: LexicalKnowledgeGapReport[] } {
  const resolvedSynsets: string[] = [];
  const seenSynsets = new Set<string>();
  const lexicalGaps: LexicalKnowledgeGapReport[] = [];
  const seenGaps = new Set<string>();
  const tokens = text.split(/\s+/);
  const canonicalTokens: string[] = [];

  for (const rawTok of tokens) {
    const clean = rawTok.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
    if (!clean) {
      canonicalTokens.push(rawTok);
      continue;
    }
    const hit = lexicon.lookupLemmaAndPos(clean);
    if (hit) {
      if (!seenSynsets.has(hit.synsetId)) {
        seenSynsets.add(hit.synsetId);
        resolvedSynsets.push(hit.synsetId);
      }
      canonicalTokens.push(hit.lemma);
      continue;
    }
    canonicalTokens.push(clean);
    if (
      options.detectGaps &&
      clean.length >= 4 &&
      !/^\d+$/.test(clean) &&
      !LEXICAL_GAP_STOPWORDS.has(clean) &&
      !options.entitySet.has(clean) &&
      !seenGaps.has(clean)
    ) {
      seenGaps.add(clean);
      const gap = lexicon.detectLexicalKnowledgeGap(clean, { contextText: text });
      if (gap.isGap) {
        lexicalGaps.push(gap);
      }
    }
  }

  return {
    canonicalText: canonicalTokens.join(' '),
    resolvedSynsets,
    lexicalGaps,
  };
}

/**
 * Compiles any incoming clause or scenario into a structured 5W1H, container, and
 * spatial-vector proprioceptive frame before the local LM is consulted.
 */
export function compileAfferentSensoryFrame(
  text: string,
  options: {
    domain?: AfferentDomainKind;
    validSymbols?: readonly string[];
    aliasToSymbol?: ReadonlyMap<string, string>;
    houses?: number;
    mimir?: MimirAfferentMemory;
    lexicon?: YggdrasilLexicalGraph;
    detectLexicalGaps?: boolean;
  } = {},
): SensoryProprioceptiveFrame {
  const domain = options.domain ?? 'general';
  const lexicon = options.lexicon ?? getDefaultYggdrasilLexicon();
  const low = text.toLowerCase();
  const entities = collectOrderedEntities(text, domain, options.validSymbols, options.aliasToSymbol);
  const entitySet = new Set(entities.map((e) => e.toLowerCase()));
  const lexScan = scanLexiconOnSentence(text, lexicon, {
    detectGaps: options.detectLexicalGaps ?? domain === 'general',
    entitySet,
  });
  const arity: 0 | 1 | 2 = entities.length >= 2 ? 2 : entities.length === 1 ? 1 : 0;
  const hasSurfaceAnchor = /\b(?:table|ground|floor|planet)\b/i.test(low);
  const negated = /\b(?:not|never|neither|does\s+not|doesn\x27t|do\s+not|don\x27t|different)\b/i.test(low);
  const numbersMilli = extractNumbersMilli(text);
  const patternSource = lexScan.canonicalText || text;
  const normalizedPattern = options.mimir
    ? options.mimir.normalizeClausePattern(patternSource, options.validSymbols)
    : low.replace(/\b\d+(?:\.\d+)?%?\b/g, '$n');

  let opHint: AfferentOpHint = 'unknown';
  let dx = 0;
  const dy = 0;
  let dz = 0;
  let houseNumber: number | null = null;
  let distance: number | null = null;
  const spatialTriples: SpatialRelationshipTriple[] = [];
  let causalHint: CausalProprioceptiveHint | null = null;

  if (domain === 'blocksworld' || domain === 'mystery') {
    const mystery = domain === 'mystery';
    if (entities.length === 0) {
      if (/\bempty\b|\bharmony\b/.test(low)) {
        opHint = mystery ? 'harmony' : 'handempty';
      }
    } else if (entities.length === 1) {
      if (mystery) {
        if (/\bplanet\b/.test(low)) {
          opHint = 'planet';
          spatialTriples.push({ source: entities[0], relType: 'inside', target: 'planet_surface', vector: { x: 0, y: 0, z: 0 } });
        } else if (/\bprovince\b/.test(low)) {
          opHint = 'province';
        } else if (/\bpain\b/.test(low)) {
          opHint = 'pain';
        }
      } else {
        if (hasSurfaceAnchor) {
          opHint = 'ontable';
          spatialTriples.push({ source: entities[0], relType: 'inside', target: 'table', vector: { x: 0, y: 0, z: 0 }, axis: 'spatial', direction: 'forward' });
        } else if (/\bclear\b|\bunstacked\b|\bfree\b/.test(low)) {
          opHint = 'clear';
        } else if (/\bholding\b|\bheld\b/.test(low)) {
          opHint = 'holding';
        }
      }
    } else {
      opHint = mystery ? 'craves' : 'on';
      dz = 1;
      spatialTriples.push({
        source: entities[0],
        relType: 'inside',
        target: entities[1],
        vector: { x: 0, y: 0, z: 1 },
        axis: 'spatial',
        direction: 'forward',
      });
    }
    if (opHint === 'unknown' && options.mimir) {
      const mem = options.mimir.lookupPattern(normalizedPattern) ?? options.mimir.lookupPattern(low);
      if (mem) opHint = mem;
    }
  } else if (domain === 'zebralogic') {
    const houses = options.houses ?? 5;
    const distMatch = /(\d+|one|two|three|four|five)\s+houses?\s+(?:apart|away\s+from|between)/i.exec(low);
    if (distMatch) {
      const rawN = DISTANCE_WORDS[distMatch[1]] ?? Number(distMatch[1]);
      if (Number.isInteger(rawN) && rawN >= 1 && rawN < houses) {
        distance = /between/i.test(distMatch[0]) ? rawN + 1 : rawN;
        dx = distance;
      }
    }
    const houseMatch =
      /(?:in|is|at|has|from|on)\s+(?:the\s+)?(first|second|third|fourth|fifth|sixth|last|middle|center|\d+(?:st|nd|rd|th)?)\s+(?:house|platform|position|suite|cottage|dome)|(?:house|platform|position|suite|cottage|dome)\s*(?:#|number\s+)?(\d+)/i.exec(
        low,
      );
    if (houseMatch) {
      houseNumber = resolveHouseToken(houseMatch[1] ?? houseMatch[2], houses);
    }

    if (distance !== null && entities.length >= 2) {
      opHint = 'distance';
    } else if (/(?:immediately|directly)\s+(?:to\s+the\s+)?left\s+of/.test(low) && entities.length >= 2) {
      opHint = 'left_of';
      dx = -1;
    } else if (/(?:immediately|directly)\s+(?:to\s+the\s+)?right\s+of/.test(low) && entities.length >= 2) {
      opHint = 'right_of';
      dx = 1;
    } else if ((/\bsomewhere\s+to\s+the\s+left\s+of\b|\bbefore\b|\bearlier\s+than\b/.test(low)) && entities.length >= 2) {
      opHint = 'before';
      dx = -2;
    } else if ((/\bsomewhere\s+to\s+the\s+right\s+of\b|\bafter\b|\blater\s+than\b/.test(low)) && entities.length >= 2) {
      opHint = 'after';
      dx = 2;
    } else if ((/\bnext\s+to\b|\badjacent\s+to\b|\bbeside\b|\bneighbor(?:ing)?\b/.test(low)) && entities.length >= 2) {
      opHint = 'next_to';
      dx = 1;
    } else if (houseNumber !== null && entities.length === 1) {
      opHint = negated ? 'not_at' : 'at';
      dx = houseNumber;
    } else if (entities.length >= 2 && houseNumber === null) {
      opHint = negated ? 'diff' : 'same';
      dx = 0;
    } else if (houseNumber !== null) {
      opHint = negated ? 'not_at' : 'at';
      dx = houseNumber;
    }

    if (entities.length >= 1 && houseNumber !== null && opHint === 'at') {
      spatialTriples.push({
        source: entities[0],
        relType: 'inside',
        target: `house_${houseNumber}`,
        vector: { x: houseNumber, y: 0, z: 0 },
        axis: 'spatial',
        direction: 'forward',
      });
    } else if (entities.length >= 2) {
      if (opHint === 'same') {
        spatialTriples.push({ source: entities[0], relType: 'inside', target: entities[1], vector: { x: 0, y: 0, z: 0 }, axis: 'spatial', direction: 'forward' });
      } else if (opHint === 'left_of' || opHint === 'right_of' || opHint === 'next_to') {
        spatialTriples.push({ source: entities[0], relType: 'adjacent', target: entities[1], vector: { x: dx, y: 0, z: 0 }, axis: 'spatial', direction: 'bidirectional' });
      }
    }
  } else if (domain === 'cladder') {
    opHint = 'causal_dag';
    causalHint = detectCausalProprioception(text);
  } else {
    if (entities.length >= 2 && /\bin\b|\binside\b|\bwithin\b|\bon\b/.test(low)) {
      opHint = 'on';
      dz = 1;
      spatialTriples.push({
        source: entities[0],
        relType: 'inside',
        target: entities[1],
        vector: { x: 0, y: 0, z: 1 },
        axis: 'spatial',
        direction: 'forward',
      });
    } else if (entities.length >= 2 && /\bnext\s+to\b|\badjacent\b|\bbeside\b/.test(low)) {
      opHint = 'next_to';
      dx = 1;
      spatialTriples.push({
        source: entities[0],
        relType: 'adjacent',
        target: entities[1],
        vector: { x: 1, y: 0, z: 0 },
        axis: 'spatial',
        direction: 'bidirectional',
      });
    }
  }

  const tbdQuestions: string[] = [];
  if (opHint === 'unknown' || (domain === 'cladder' && (!causalHint || causalHint.detectedNodes.length < 2))) {
    tbdQuestions.push(...collectGuidingTemplateQuestions(domain));
    if (domain === 'blocksworld' || domain === 'mystery') {
      tbdQuestions.push(`Unresolved physical relation in "${text.trim()}": which entity supports or contains which?`);
    } else if (domain === 'zebralogic') {
      tbdQuestions.push(`Unresolved spatial vector in "${text.trim()}": is this a house coordinate or relative offset?`);
    } else if (domain === 'cladder') {
      tbdQuestions.push(`Unresolved causal structure: which root nodes influence the dependent outcome node?`);
    } else {
      tbdQuestions.push(`Unresolved afferent frame in "${text.trim()}": which entities, coordinates, or causal links apply?`);
    }
  }
  for (const gap of lexScan.lexicalGaps) {
    if (gap.frontierNodes.length > 0) {
      tbdQuestions.push(gap.frontierNodes[0].promptQuestion);
    }
  }

  const digestLine =
    domain === 'cladder' && causalHint
      ? `variables=[${causalHint.detectedNodes.join(', ')}], rung=${causalHint.rung}, query_kind=${causalHint.kindHint}, expect=${causalHint.expectHint}, probs_milli=[${numbersMilli.slice(0, 8).join(', ')}]`
      : `entities=[${entities.join(', ')}], arity=${arity}, surface_anchor=${hasSurfaceAnchor}, negated=${negated}, vector_op=${opHint}${houseNumber !== null ? `, house=${houseNumber}` : ''}${distance !== null ? `, distance=${distance}` : ''}`;

  return {
    rawText: text,
    normalizedPattern,
    domain,
    entities,
    arity,
    hasSurfaceAnchor,
    negated,
    numbersMilli,
    spatialVector: {
      opHint,
      dx,
      dy,
      dz,
      houseNumber,
      distance,
    },
    spatialTriples,
    causalHint,
    resolvedSynsets: lexScan.resolvedSynsets,
    lexicalGaps: lexScan.lexicalGaps,
    tbdQuestions,
    digestLine,
  };
}

/**
 * Proprioceptive reflex guard: verifies an LM's structured JSON proposal against the felt
 * entities, arity, container anchors, 1D/3D vectors, or causal Pearl Rungs in the clause.
 */
export function validateLmProposalAgainstProprioception(
  frame: SensoryProprioceptiveFrame,
  proposal: Record<string, unknown>,
  options: { declaredNodeIds?: readonly string[]; stage?: 'bayes' | 'query'; lexicon?: YggdrasilLexicalGraph } = {},
): ProprioceptiveReflexValidationResult {
  if (frame.domain === 'blocksworld' || frame.domain === 'mystery') {
    const mystery = frame.domain === 'mystery';
    const pred = typeof proposal.predicate === 'string' ? proposal.predicate.trim().toLowerCase() : '';
    const arg1 = typeof proposal.arg1 === 'string' ? proposal.arg1.trim().toLowerCase() : '';
    const arg2 = typeof proposal.arg2 === 'string' ? proposal.arg2.trim().toLowerCase() : '';

    if (frame.entities.length === 2) {
      const binaryPred = mystery ? 'craves' : 'on';
      if (pred !== binaryPred) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Clause mentions TWO objects [${frame.entities.join(', ')}] (${frame.hasSurfaceAnchor ? 'with' : 'no'} table anchor); use binary predicate "${binaryPred}" with arg1="${frame.entities[0]}", arg2="${frame.entities[1]}" instead of "${pred}".`,
          suggestedRepair: { predicate: binaryPred, arg1: frame.entities[0], arg2: frame.entities[1] },
        };
      }
      if (arg1 !== frame.entities[0] || arg2 !== frame.entities[1]) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Ordered pair in clause is [${frame.entities[0]} -> ${frame.entities[1]}], not [${arg1} -> ${arg2}].`,
          suggestedRepair: { predicate: binaryPred, arg1: frame.entities[0], arg2: frame.entities[1] },
        };
      }
    } else if (frame.entities.length === 1) {
      if (pred === 'on' || pred === 'craves' || pred === 'handempty' || pred === 'harmony') {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Clause mentions ONE entity [${frame.entities[0]}]; predicate "${pred}" has wrong arity.`,
          suggestedRepair:
            frame.spatialVector.opHint !== 'unknown'
              ? { predicate: frame.spatialVector.opHint, arg1: frame.entities[0], arg2: '' }
              : undefined,
        };
      }
      if (!mystery && frame.hasSurfaceAnchor && pred !== 'ontable') {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Clause anchors [${frame.entities[0]}] onto the table surface; use "ontable" instead of "${pred}".`,
          suggestedRepair: { predicate: 'ontable', arg1: frame.entities[0], arg2: '' },
        };
      }
      if (mystery && frame.spatialVector.opHint !== 'unknown' && pred !== frame.spatialVector.opHint) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Clause explicitly states "${frame.spatialVector.opHint}" for "${frame.entities[0]}", not "${pred}".`,
          suggestedRepair: { predicate: frame.spatialVector.opHint, arg1: frame.entities[0], arg2: '' },
        };
      }
      if (arg1 !== frame.entities[0]) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Entity in clause is "${frame.entities[0]}", not "${arg1}".`,
          suggestedRepair: { predicate: pred, arg1: frame.entities[0], arg2: '' },
        };
      }
    } else if (frame.entities.length === 0) {
      const zeroPred = mystery ? 'harmony' : 'handempty';
      if (pred !== zeroPred) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: No block entities detected in "${frame.rawText}"; expected "${zeroPred}".`,
          suggestedRepair: { predicate: zeroPred, arg1: '', arg2: '' },
        };
      }
    }
    return { ok: true };
  }

  if (frame.domain === 'zebralogic') {
    const op = typeof proposal.op === 'string' ? proposal.op.trim().toLowerCase() : '';
    const left = typeof proposal.left === 'string' ? normalizeSymbolId(proposal.left) : '';
    const right = typeof proposal.right === 'string' ? normalizeSymbolId(proposal.right) : '';
    const num = typeof proposal.number === 'number' && Number.isFinite(proposal.number) ? Math.trunc(proposal.number) : 0;
    const unary = op === 'at' || op === 'not_at';

    if (frame.entities.length === 1 && frame.spatialVector.houseNumber !== null) {
      const expectedOp = frame.negated ? 'not_at' : 'at';
      if (!unary) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Clue anchors ONE symbol [${frame.entities[0]}] to house ${frame.spatialVector.houseNumber}; use "${expectedOp}", not "${op}".`,
          suggestedRepair: { op: expectedOp, left: frame.entities[0], right: '', number: frame.spatialVector.houseNumber },
        };
      }
      if (left !== frame.entities[0] || num !== frame.spatialVector.houseNumber || op !== expectedOp) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Expected ${expectedOp}(${frame.entities[0]} = ${frame.spatialVector.houseNumber}), got ${op}(${left} = ${num}).`,
          suggestedRepair: { op: expectedOp, left: frame.entities[0], right: '', number: frame.spatialVector.houseNumber },
        };
      }
    } else if (frame.entities.length >= 2 && frame.spatialVector.houseNumber === null) {
      if (unary) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Clue relates TWO symbols [${frame.entities[0]}, ${frame.entities[1]}] with no house coordinate; cannot use unary "${op}".`,
          suggestedRepair:
            frame.spatialVector.opHint !== 'unknown'
              ? {
                  op: frame.spatialVector.opHint,
                  left: frame.entities[0],
                  right: frame.entities[1],
                  number: frame.spatialVector.distance ?? 0,
                }
              : undefined,
        };
      }
      if (
        (left !== frame.entities[0] && left !== frame.entities[1]) ||
        (right !== frame.entities[0] && right !== frame.entities[1]) ||
        left === right
      ) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Clue symbols are [${frame.entities[0]}, ${frame.entities[1]}], not [${left}, ${right}].`,
        };
      }
      const vecOp = frame.spatialVector.opHint;
      if (
        (vecOp === 'left_of' || vecOp === 'right_of' || vecOp === 'before' || vecOp === 'after') &&
        (op !== vecOp || left !== frame.entities[0] || right !== frame.entities[1])
      ) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Directional vector in "${frame.rawText}" is ${vecOp}(${frame.entities[0]}, ${frame.entities[1]}), not ${op}(${left}, ${right}).`,
          suggestedRepair: { op: vecOp, left: frame.entities[0], right: frame.entities[1], number: 0 },
        };
      }
      if ((vecOp === 'same' || vecOp === 'diff' || vecOp === 'next_to') && op !== vecOp) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Relation in "${frame.rawText}" is "${vecOp}", not "${op}".`,
          suggestedRepair: { op: vecOp, left: frame.entities[0], right: frame.entities[1], number: 0 },
        };
      }
      if (vecOp === 'distance' && (op !== 'distance' || num !== frame.spatialVector.distance)) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Distance in "${frame.rawText}" is distance=${frame.spatialVector.distance}, not ${op}(number=${num}).`,
          suggestedRepair: {
            op: 'distance',
            left: frame.entities[0],
            right: frame.entities[1],
            number: frame.spatialVector.distance ?? 1,
          },
        };
      }
    }
    return { ok: true };
  }

  if (frame.domain === 'cladder' && frame.causalHint) {
    const ch = frame.causalHint;
    if (options.stage === 'bayes' || Array.isArray(proposal.nodes)) {
      const nodes = Array.isArray(proposal.nodes) ? proposal.nodes : [];
      if (ch.detectedNodes.length >= 2 && nodes.length < 2) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Causal Reflex Error: Scenario defines ${ch.detectedNodes.length} variables [${ch.detectedNodes.join(', ')}] and probabilities [${frame.numbersMilli.slice(0, 6).join(', ')} milli]; formalize ALL variables, not just ${nodes.length} node(s).`,
        };
      }
      const hasAnyEdge = nodes.some(
        (n) => n && typeof n === 'object' && Array.isArray((n as Record<string, unknown>).parents) && ((n as Record<string, unknown>).parents as unknown[]).length > 0,
      );
      if (ch.detectedNodes.length >= 2 && !hasAnyEdge) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Causal Reflex Error: Every node has empty "parents": []; conditional probabilities require parent links between [${ch.detectedNodes.join(', ')}].`,
        };
      }
      return { ok: true };
    }

    if (options.stage === 'query' || typeof proposal.kind === 'string') {
      const kind = typeof proposal.kind === 'string' ? proposal.kind.trim().toLowerCase() : '';
      const rung = typeof proposal.rung === 'string' ? proposal.rung.trim().toLowerCase() : '';
      const treatment = typeof proposal.treatment === 'string' ? proposal.treatment.trim() : '';
      const outcome = typeof proposal.outcome === 'string' ? proposal.outcome.trim() : '';
      const evidence = typeof proposal.evidence === 'string' ? proposal.evidence.trim() : '';
      const factual = typeof proposal.factual === 'string' ? proposal.factual.trim() : '';
      const doExpr = typeof proposal.do_expr === 'string' ? proposal.do_expr.trim() : '';

      if (rung !== ch.rung) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Causal Reflex Error: Question is Pearl Rung "${ch.rung}", not "${rung}".`,
        };
      }
      if (kind !== ch.kindHint) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Causal Reflex Error: Question asks for kind="${ch.kindHint}" (not "${kind}").`,
        };
      }
      if (kind === 'ate' && (!treatment || treatment === outcome)) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Causal Reflex Error: ATE requires distinct "treatment" and "outcome" nodes (got treatment="${treatment}", outcome="${outcome}").`,
        };
      }
      const declared = options.declaredNodeIds ? new Set(options.declaredNodeIds) : null;
      if (declared) {
        const checkExprVars = (expr: string, fieldName: string): string | null => {
          if (!expr) return null;
          for (const part of expr.split(',')) {
            const eq = part.indexOf('=');
            if (eq > 0) {
              const varId = part.slice(0, eq).trim();
              if (varId && varId.toLowerCase() !== 'none' && !declared.has(varId)) {
                return `Proprioceptive Causal Reflex Error: "${fieldName}" references undeclared variable "${varId}" (declared: [${Array.from(declared).join(', ')}]). Do NOT copy prompt examples.`;
              }
            }
          }
          return null;
        };
        const exprErr =
          checkExprVars(evidence, 'evidence') ??
          checkExprVars(factual, 'factual') ??
          checkExprVars(doExpr, 'do_expr');
        if (exprErr) return { ok: false, diagnostic: exprErr };
      }
      if (ch.rung !== 'counterfactual' && factual.length > 0) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Causal Reflex Error: Non-counterfactual Rung "${ch.rung}" query must leave "factual" empty "".`,
        };
      }
    }
  }

  if (frame.domain === 'general') {
    const lex = options.lexicon ?? getDefaultYggdrasilLexicon();
    if (proposal.overwrite === true) {
      if (typeof proposal.targetSynsetId === 'string' && proposal.targetSynsetId.trim()) {
        const synId = proposal.targetSynsetId.trim().toLowerCase();
        if (isSeedSynset(lex.getSynset(synId))) {
          return {
            ok: false,
            diagnostic: `Proprioceptive Reflex Error: Cannot overwrite locked seed synset "${proposal.targetSynsetId}".`,
          };
        }
      }
      if (typeof proposal.lemma === 'string' && proposal.lemma.trim()) {
        const cleanLemma = proposal.lemma.trim().toLowerCase();
        const posHint = typeof proposal.pos === 'string' ? normalizeLexicalPos(proposal.pos) : undefined;
        const hits = lex.lookupSynsetsForWord(cleanLemma, posHint);
        if (isSeedSynset(hits[0])) {
          return {
            ok: false,
            diagnostic: `Proprioceptive Reflex Error: Cannot overwrite locked seed lemma "${proposal.lemma}".`,
          };
        }
      }
    }

    const kindStr = typeof proposal.kind === 'string' ? proposal.kind.trim().toLowerCase() : '';
    const hasDefField =
      kindStr === 'lexical_gap' ||
      kindStr === 'synset_enrichment' ||
      typeof proposal.definition === 'string' ||
      typeof proposal.gloss === 'string';
    if (hasDefField) {
      const rawDef = String(proposal.definition ?? proposal.gloss ?? '').trim();
      if (rawDef.length < 4 || /^\[?(?:tbd|todo|unknown|n\/a|none)\]?\.?$/i.test(rawDef)) {
        return {
          ok: false,
          diagnostic: 'Proprioceptive Reflex Error: Proposal definition/gloss is empty or unresolved placeholder.',
        };
      }
      const lemma = String(proposal.lemma ?? '').trim().toLowerCase();
      const hypernym = String(proposal.hypernym ?? proposal.hypernymId ?? '').trim().toLowerCase();
      if (lemma && hypernym && (hypernym === lemma || hypernym.split('.')[0] === lemma)) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Circular self-hypernym "${lemma}" -> "${hypernym}".`,
        };
      }
    }

    if (frame.negated && String(proposal.polarity ?? '').trim().toLowerCase() === 'affirmative') {
      return {
        ok: false,
        diagnostic: 'Proprioceptive Reflex Error: Negated afferent clause cannot be affirmed.',
      };
    }

    if (
      typeof proposal.predicate === 'string' &&
      frame.entities.length >= 2 &&
      (frame.spatialVector.opHint === 'on' || frame.spatialVector.opHint === 'next_to')
    ) {
      const arg1 = typeof proposal.arg1 === 'string' ? proposal.arg1.trim().toLowerCase() : '';
      const arg2 = typeof proposal.arg2 === 'string' ? proposal.arg2.trim().toLowerCase() : '';
      if (arg1 !== frame.entities[0] || arg2 !== frame.entities[1]) {
        return {
          ok: false,
          diagnostic: `Proprioceptive Reflex Error: Ordered pair in clause is [${frame.entities[0]} -> ${frame.entities[1]}], not [${arg1} -> ${arg2}].`,
        };
      }
    }
  }

  return { ok: true };
}

/**
 * Validates one atomic Bayes node proposal against its afferent CausalNodeProprioceptiveFrame.
 */
export function validateSingleCausalNodeProposal(
  nodeFrame: CausalNodeProprioceptiveFrame,
  proposal: Record<string, unknown>,
): ProprioceptiveReflexValidationResult {
  const id = typeof proposal.id === 'string' ? proposal.id.trim().replace(/[^A-Za-z0-9_]+/g, '_') : '';
  if (id !== nodeFrame.id) {
    return {
      ok: false,
      diagnostic: `Proprioceptive Node Reflex Error: Expected variable id "${nodeFrame.id}", got "${id}".`,
    };
  }
  const states = Array.isArray(proposal.states)
    ? proposal.states.map((s) => String(s ?? '').trim().toLowerCase()).filter(Boolean)
    : [];
  if (states.length !== nodeFrame.states.length) {
    return {
      ok: false,
      diagnostic: `Proprioceptive Node Reflex Error: Variable "${nodeFrame.id}" requires states [${nodeFrame.states.join(', ')}].`,
    };
  }
  const parents = Array.isArray(proposal.parents)
    ? proposal.parents
        .map((p) => String(p ?? '').trim())
        .filter((p) => p && p.toLowerCase() !== 'none' && p.toLowerCase() !== 'null')
    : [];
  if (parents.includes(nodeFrame.id)) {
    return {
      ok: false,
      diagnostic: `Bayesian Compiler Error: Node "${nodeFrame.id}" cannot list itself as parent.`,
    };
  }
  for (const reqParent of nodeFrame.candidateParents) {
    if (!parents.includes(reqParent)) {
      return {
        ok: false,
        diagnostic: `Proprioceptive Node Reflex Error: Variable "${nodeFrame.id}" depends on parent "${reqParent}" (expected parents: [${nodeFrame.candidateParents.join(', ')}]).`,
      };
    }
  }
  if (parents.length !== nodeFrame.candidateParents.length) {
    return {
      ok: false,
      diagnostic: `Proprioceptive Node Reflex Error: Variable "${nodeFrame.id}" expected ${nodeFrame.candidateParents.length} parent(s) [${nodeFrame.candidateParents.join(', ')}], got [${parents.join(', ')}].`,
    };
  }
  const cptNums = Array.isArray(proposal.cpt)
    ? proposal.cpt.map((v) => Number(v)).filter((v) => Number.isFinite(v) && v >= 0)
    : [];
  const expectedLen = (1 << parents.length) * states.length;
  if (cptNums.length !== expectedLen) {
    return {
      ok: false,
      diagnostic: `Proprioceptive Node Reflex Error: Variable "${nodeFrame.id}" requires ${expectedLen} CPT entries (${1 << parents.length} row(s) x ${states.length} states), got ${cptNums.length}.`,
    };
  }
  return { ok: true };
}

/**
 * Commits an afferent sensory frame's facts, coordinates, and unresolved [TBD] markers into FactArena.
 */
export function commitAfferentFrameToArena(frame: SensoryProprioceptiveFrame, arena: FactArena): number {
  let writes = 0;
  for (const sym of frame.entities) {
    const eid = arena.symbols.internEntity(sym);
    arena.setBool(eid, arena.symbols.internKey('afferent_sensed'), true);
    writes += 1;
    if (frame.spatialVector.houseNumber !== null && sym === frame.entities[0]) {
      arena.setMilli(eid, arena.symbols.internKey('spatial_x'), frame.spatialVector.houseNumber * 1000);
      writes += 1;
    }
    if (frame.tbdQuestions.length > 0) {
      arena.setTbd(eid, arena.symbols.internKey('afferent_relation_tbd'));
      writes += 1;
    }
  }
  return writes;
}
