// @target: /packages/core/src/cognition/nameFold.ts [new file] | @lang: typescript | @theory: Unicode Normalization
// @intent: Fold accent and case variants of a name onto one identity key, and pick the clearest written form.

const CONTEXT_CUE_STOPWORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'almost', 'alone', 'along', 'already', 'also',
  'although', 'always', 'among', 'another', 'around', 'because', 'become', 'becomes', 'became',
  'been', 'before', 'behind', 'being', 'below', 'beneath', 'beside', 'between', 'beyond', 'both',
  'called', 'could', 'describe', 'described', 'describes', 'does', 'doing', 'done', 'down', 'during',
  'each', 'either', 'else', 'even', 'ever', 'every', 'example', 'examples', 'figure', 'first',
  'following', 'found', 'fr' + 'om', 'further', 'given', 'have', 'having', 'here', 'hers',
  'herself', 'himself', 'however', 'including', 'into', 'itself', 'just', 'known', 'last', 'less',
  'like', 'made', 'make', 'makes', 'many', 'might', 'more', 'most', 'much', 'must', 'neither',
  'never', 'next', 'none', 'only', 'other', 'others', 'otherwise', 'ours', 'ourselves', 'over',
  'paper', 'papers', 'result', 'results', 'same', 'section', 'several', 'shall', 'should', 'show',
  'shown', 'shows', 'since', 'some', 'studied', 'studies', 'study', 'such', 'table', 'than',
  'that', 'their', 'theirs', 'them', 'themselves', 'then', 'there', 'these', 'they', 'this',
  'those', 'though', 'through', 'thus', 'under', 'until', 'used', 'uses', 'using', 'very', 'were',
  'what', 'whatever', 'when', 'where', 'whereas', 'whether', 'which', 'while', 'whom', 'whose',
  'will', 'with', 'within', 'without', 'would', 'your', 'yours', 'yourself', 'yourselves',
]);

/**
 * Identity key for a name. Accent marks and case differences fold together,
 * so Dantès, Dantes, and DANTÈS share one key. Apostrophe glyphs fold together too.
 */
export function foldEntityName(name: string): string {
  let folded = '';
  let pendingSpace = false;
  for (const ch of name.normalize('NFD')) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0x0300 && cp <= 0x036f) continue;
    if (cp === 0x2019 || cp === 0x02bc) {
      folded += '\u0027';
      pendingSpace = false;
      continue;
    }
    if (cp === 32 || cp === 9 || cp === 10 || cp === 13) {
      if (folded.length > 0) pendingSpace = true;
      continue;
    }
    if (pendingSpace) {
      folded += ' ';
      pendingSpace = false;
    }
    folded += ch.toLowerCase();
  }
  return folded;
}

/** Higher rank is the surface form worth showing: accents, then mixed case, then length. */
export function entitySurfaceRank(name: string): number {
  let marks = 0;
  let hasUpper = false;
  let hasLower = false;
  for (const ch of name.normalize('NFD')) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp >= 0x0300 && cp <= 0x036f) {
      marks += 1;
      continue;
    }
    const lower = ch.toLowerCase();
    const upper = ch.toUpperCase();
    if (lower === upper) continue;
    if (ch === upper) hasUpper = true;
    else hasLower = true;
  }
  let rank = marks * 100;
  if (hasUpper && hasLower) rank += 20;
  else if (hasUpper) rank += 10;
  rank += Math.min(name.length, 80) / 100;
  return rank;
}

export function preferEntitySurface(current: string, incoming: string): string {
  if (!current) return incoming;
  if (!incoming) return current;
  return entitySurfaceRank(incoming) > entitySurfaceRank(current) ? incoming : current;
}

export type EntityMergeReason =
  | 'accent-or-case'
  | 'possessive'
  | 'surname-full-name'
  | 'plural'
  | 'derived-name';

const NAME_PARTICLES = new Set([
  'de', 'del', 'della', 'di', 'da', 'van', 'von', 'der', 'den', 'la', 'le', 'st', 'saint',
]);

function isApostrophe(code: number): boolean {
  return code === 0x27 || code === 0x2019 || code === 0x02bc;
}

/** Freud's, Freud’s, and Rogers's all reduce to the bare name. */
export function stripTrailingPossessive(name: string): string {
  let end = name.length;
  while (end > 0) {
    const code = name.charCodeAt(end - 1);
    if (code !== 32 && code !== 9) break;
    end -= 1;
  }
  if (end >= 2) {
    const prev = name.charCodeAt(end - 2);
    const last = name.charCodeAt(end - 1);
    if (isApostrophe(prev) && (last === 0x73 || last === 0x53)) {
      return name.slice(0, end - 2).trim();
    }
    if ((prev === 0x73 || prev === 0x53) && isApostrophe(last)) {
      return name.slice(0, end - 1).trim();
    }
  }
  return name.slice(0, end).trim();
}

/** Identity key: possessives, accents, and case fold together. */
export function entityIdentityKey(name: string): string {
  return foldEntityName(stripTrailingPossessive(name));
}

export const SINGULAR_S_EXCEPTIONS: ReadonlySet<string> = new Set([
  'gas', 'lens', 'iris', 'axis', 'basis', 'crisis', 'thesis', 'pelvis', 'dermis',
  'epidermis', 'species', 'series', 'feces', 'pancreas', 'atlas', 'canvas', 'chaos',
  'cosmos', 'ethos', 'pathos', 'news', 'means', 'physics', 'genetics', 'optics',
  'ethics', 'acoustics', 'kinetics', 'dynamics', 'mechanics', 'statistics', 'economics',
  'linguistics', 'mathematics', 'electronics', 'thermodynamics', 'biomechanics',
  'diabetes', 'rabies', 'herpes', 'measles', 'mumps', 'rickets', 'shingles', 'caries',
  'biceps', 'triceps', 'quadriceps', 'forceps', 'corps', 'chassis', 'debris',
  'status', 'focus', 'radius', 'nucleus', 'hippocampus', 'thalamus', 'hypothalamus',
  'bronchus', 'esophagus', 'uterus', 'fetus', 'virus', 'mucus', 'sinus', 'plexus',
  'sulcus', 'gyrus', 'bolus', 'corpus', 'stimulus', 'apparatus', 'homeostasis',
  'osmosis', 'mitosis', 'meiosis', 'necrosis', 'fibrosis', 'stenosis', 'thrombosis',
  'acidosis', 'alkalosis', 'cyanosis', 'analysis', 'synthesis', 'hydrolysis',
  'glycolysis', 'paralysis', 'dialysis', 'hypothesis', 'metamorphosis',
  'photosynthesis', 'prognosis', 'diagnosis', 'neurosis', 'psychosis', 'cirrhosis',
  'arthritis', 'gastritis', 'meningitis', 'dermatitis', 'hepatitis', 'bronchitis',
  'nephritis', 'otitis', 'sinusitis', 'tendinitis', 'pericarditis', 'endocarditis',
  'myocarditis', 'myositis', 'osteoporosis', 'process', 'stress', 'mass', 'class',
  'glass', 'access', 'excess',
]);

const IE_STEM_PLURALS = new Set([
  'calories', 'movies', 'cookies', 'zombies', 'genies', 'prairies', 'reveries',
  'valkyries', 'aeries',
]);

const SPECIAL_COMMON_PLURALS: Record<string, string> = Object.assign(Object.create(null), {
  lenses: 'lens',
  gases: 'gas',
  viruses: 'virus',
  sinuses: 'sinus',
  alveoli: 'alveolus',
  bronchi: 'bronchus',
  ganglia: 'ganglion',
  nuclei: 'nucleus',
  atria: 'atrium',
  villi: 'villus',
  stimuli: 'stimulus',
  vertebrae: 'vertebra',
  fasciae: 'fascia',
  laminae: 'lamina',
  meninges: 'meninx',
  foci: 'focus',
  radii: 'radius',
  cilia: 'cilium',
  flagella: 'flagellum',
  mitochondria: 'mitochondrion',
  bacteria: 'bacterium',
  criteria: 'criterion',
  phenomena: 'phenomenon',
  teeth: 'tooth',
  feet: 'foot',
  children: 'child',
  men: 'man',
  women: 'woman',
  knives: 'knife',
  leaves: 'leaf',
  wolves: 'wolf',
  lives: 'life',
  halves: 'half',
  selves: 'self',
});

/** Conservative common-noun singularization for single tokens; preserves singular -s/-us/-is/-ss/-ics words. */
export function singularizeCommonNounWord(rawWord: string): string {
  const folded = foldEntityName(stripTrailingPossessive(rawWord));
  if (!folded || folded.includes(' ') || folded.length < 4) return folded;
  if (Object.prototype.hasOwnProperty.call(SPECIAL_COMMON_PLURALS, folded)) {
    return SPECIAL_COMMON_PLURALS[folded];
  }
  if (SINGULAR_S_EXCEPTIONS.has(folded)) return folded;
  if (/(?:ss|us|is|os|as|ics|sis|ness|less|ous|itis|osis)$/.test(folded)) return folded;
  if (IE_STEM_PLURALS.has(folded)) return folded.slice(0, -1);
  if (folded.endsWith('ies') && folded.length > 4) {
    const pre = folded.charAt(folded.length - 4);
    if (pre && !'aeiou'.includes(pre)) return `${folded.slice(0, -3)}y`;
  }
  if (/(?:sses|ches|shes|xes|zes)$/.test(folded) && folded.length > 4) return folded.slice(0, -2);
  if (folded.endsWith('s')) return folded.slice(0, -1);
  return folded;
}

/** Singular/plural identity key for common nouns; personal names and acronyms stay exact. */
export function commonNounIdentityKey(
  name: string,
  options: { personal?: boolean; sig?: string } = {},
): string {
  const exact = entityIdentityKey(name);
  if (!exact) return '';
  const sigUpper = String(options.sig ?? '').trim().toUpperCase();
  if (options.personal === true || PERSON_SIGS.has(sigUpper) || isFullPersonalName(name)) return exact;
  const trimmed = stripTrailingPossessive(name).trim();
  const rawLast = trimmed.split(/\s+/).pop() ?? '';
  if (rawLast.length >= 2 && rawLast === rawLast.toUpperCase() && /[A-Z]/.test(rawLast)) return exact;
  const parts = exact.split(' ');
  const tail = singularizeCommonNounWord(parts[parts.length - 1]);
  parts[parts.length - 1] = tail || parts[parts.length - 1];
  return parts.join(' ');
}

/** Prefer the singular common-noun surface when current and incoming share a lemma. */
export function preferSingularCommonTitle(
  current: string,
  incoming: string,
  options: { personal?: boolean; sig?: string } = {},
): string {
  if (!current) return incoming;
  if (!incoming) return current;
  const currExact = entityIdentityKey(current);
  const incExact = entityIdentityKey(incoming);
  const currLemma = commonNounIdentityKey(current, options);
  const incLemma = commonNounIdentityKey(incoming, options);
  if (currLemma && currLemma === incLemma && currExact !== incExact) {
    const currIsSingular = currExact === currLemma;
    const incIsSingular = incExact === incLemma;
    if (currIsSingular !== incIsSingular) return incIsSingular ? incoming : current;
  }
  return preferEntitySurface(current, incoming);
}

function nameTokens(name: string): string[] {
  const cleaned = stripTrailingPossessive(name).replace(/[.]/g, ' ');
  const parts: string[] = [];
  let cur = '';
  for (const ch of cleaned) {
    if (ch === ' ' || ch === '\t' || ch === '\n') {
      if (cur) parts.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur) parts.push(cur);
  return parts;
}

function contentTokens(name: string): string[] {
  return nameTokens(name).filter((part) => !NAME_PARTICLES.has(part.toLowerCase()));
}

function startsWithCapitalLetter(word: string): boolean {
  const cp = word.codePointAt(0);
  if (cp === undefined) return false;
  const ch = String.fromCodePoint(cp);
  const lower = ch.toLowerCase();
  const upper = ch.toUpperCase();
  return lower !== upper && ch === upper;
}

/** Two or more capitalized tokens, initials allowed: Ivan Pavlov, B. F. Skinner. */
export function isFullPersonalName(name: string): boolean {
  const parts = nameTokens(name);
  if (parts.length < 2 || parts.length > 5) return false;
  let content = 0;
  for (const part of parts) {
    if (NAME_PARTICLES.has(part.toLowerCase())) continue;
    if (part.length === 1) {
      if (!startsWithCapitalLetter(part)) return false;
      content += 1;
      continue;
    }
    if (!startsWithCapitalLetter(part)) return false;
    content += 1;
  }
  const last = contentTokens(name).pop() ?? '';
  return content >= 2 && last.length >= 3;
}

function lastSurname(name: string): string {
  const parts = contentTokens(name).filter((part) => part.length > 1);
  return parts.length > 0 ? parts[parts.length - 1] : '';
}

function preferClusterSurface(current: string, incoming: string): string {
  const currentBare = stripTrailingPossessive(current) === current.trim();
  const incomingBare = stripTrailingPossessive(incoming) === incoming.trim();
  if (currentBare !== incomingBare) return incomingBare ? incoming : current;
  const currentTokens = contentTokens(current).length;
  const incomingTokens = contentTokens(incoming).length;
  if (incomingTokens !== currentTokens) return incomingTokens > currentTokens ? incoming : current;
  return preferEntitySurface(current, incoming);
}

export interface SurfaceName {
  /** Caller id so two mentions with the same name can stay in different clusters. */
  id?: string;
  name: string;
  count?: number;
  /** Set when the caller believes this surface names a person, not a concept. */
  personal?: boolean;
  /** Card type, when known. Conflicting types must not share a card. */
  sig?: string;
  /** Other names this mention is tied to by a relation in the same context. */
  neighbours?: readonly string[];
}

const PERSON_SIGS = new Set(['PER', 'CHA', 'NPC']);

export function sigCompatibility(left?: string, right?: string): 'compatible' | 'conflict' | 'unknown' {
  const a = String(left ?? '').trim().toUpperCase();
  const b = String(right ?? '').trim().toUpperCase();
  if (!a || !b || a === 'CPT' || b === 'CPT' || a === 'LOR' || b === 'LOR') return 'unknown';
  if (a === b) return 'compatible';
  if (PERSON_SIGS.has(a) && PERSON_SIGS.has(b)) return 'compatible';
  return 'conflict';
}

function neighbourKeys(list: readonly string[] | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of list ?? []) {
    const key = entityIdentityKey(raw);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function expandCueKeysWithLemma(keys: readonly string[]): Set<string> {
  const expanded = new Set<string>();
  for (const key of keys) {
    if (!key) continue;
    expanded.add(key);
    const lemma = commonNounIdentityKey(key);
    if (lemma) expanded.add(lemma);
  }
  return expanded;
}

/** support: context agrees. conflict: context disagrees. ambiguous: not enough to choose. */
export function relateMentionContext(
  left: { sig?: string; neighbours?: readonly string[] },
  right: { sig?: string; neighbours?: readonly string[] },
): 'support' | 'conflict' | 'ambiguous' {
  if (sigCompatibility(left.sig, right.sig) === 'conflict') return 'conflict';
  const a = neighbourKeys(left.neighbours);
  const b = neighbourKeys(right.neighbours);
  if (a.length > 0 && b.length > 0) {
    const rightSet = expandCueKeysWithLemma(b);
    for (const key of expandCueKeysWithLemma(a)) {
      if (rightSet.has(key)) return 'support';
    }
    return 'conflict';
  }
  return 'ambiguous';
}

function isCueCharCode(cp: number): boolean {
  return (
    (cp >= 65 && cp <= 90) ||
    (cp >= 97 && cp <= 122) ||
    (cp >= 48 && cp <= 57) ||
    cp === 45 ||
    cp >= 0xc0
  );
}

/**
 * Single-pass extractor of meaningful lowercase context cues from evidence text,
 * excluding stopwords, short tokens, numbers, and words from the entity's own name.
 */
export function extractContextCues(text: string, excludeName = '', limit = 8): string[] {
  if (!text || limit <= 0) return [];
  const excluded = new Set<string>();
  if (excludeName) {
    for (const part of neighbourKeys([excludeName])) excluded.add(part);
    const cleaned = foldEntityName(stripTrailingPossessive(excludeName));
    let s = -1;
    for (let i = 0; i <= cleaned.length; i += 1) {
      const cp = i < cleaned.length ? cleaned.charCodeAt(i) : 32;
      if (i < cleaned.length && isCueCharCode(cp)) {
        if (s < 0) s = i;
      } else if (s >= 0) {
        const tok = cleaned.slice(s, i);
        if (tok) excluded.add(tok);
        s = -1;
      }
    }
  }
  const out: string[] = [];
  const seen = new Set<string>();
  let start = -1;
  const len = text.length;
  for (let i = 0; i <= len; i += 1) {
    const cp = i < len ? text.charCodeAt(i) : 32;
    if (i < len && isCueCharCode(cp)) {
      if (start < 0) start = i;
      continue;
    }
    if (start < 0) continue;
    const rawTok = text.slice(start, i);
    start = -1;
    const folded = foldEntityName(stripTrailingPossessive(rawTok));
    let clean = folded;
    while (clean.startsWith('-')) clean = clean.slice(1);
    while (clean.endsWith('-')) clean = clean.slice(0, -1);
    if (clean.length < 4) continue;
    let digitsOnly = true;
    for (let k = 0; k < clean.length; k += 1) {
      const c = clean.charCodeAt(k);
      if (c < 48 || c > 57) {
        digitsOnly = false;
        break;
      }
    }
    if (digitsOnly) continue;
    if (CONTEXT_CUE_STOPWORDS.has(clean) || excluded.has(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

export interface MentionContextInput {
  sig?: string;
  neighbours?: readonly string[];
  contextCues?: readonly string[];
}

export interface CardScopeCandidate {
  sig?: string;
  scopes: readonly string[];
  fallbackCues?: readonly string[];
}

function parseScopeCues(scope: string): string[] {
  const colon = scope.indexOf(':');
  const head = colon >= 0 ? scope.slice(colon + 1) : scope;
  if (!head || head === 'none') return [];
  return head.split('+').filter(Boolean);
}

/** Check an incoming mention against every recorded context scope (plus fallback cues) of a card. */
export function evaluateMentionAgainstCardScopes(
  incoming: MentionContextInput,
  candidate: CardScopeCandidate,
): 'support' | 'conflict' | 'ambiguous' {
  if (sigCompatibility(incoming.sig, candidate.sig) === 'conflict') return 'conflict';
  const incomingKeys = neighbourKeys([
    ...(incoming.neighbours ?? []),
    ...(incoming.contextCues ?? []),
  ]);
  const candidateCues = new Set<string>();
  for (const scope of candidate.scopes) {
    for (const cue of parseScopeCues(scope)) candidateCues.add(cue);
  }
  for (const cue of neighbourKeys(candidate.fallbackCues)) {
    candidateCues.add(cue);
  }
  if (incomingKeys.length === 0 || candidateCues.size === 0) return 'ambiguous';
  const candidateExpanded = expandCueKeysWithLemma([...candidateCues]);
  for (const key of expandCueKeysWithLemma(incomingKeys)) {
    if (candidateExpanded.has(key)) return 'support';
  }
  return 'conflict';
}

/** Scope key so the same surface can name different cards in different contexts. */
export function mentionScope(
  sig: string | undefined,
  neighbours: readonly string[] | undefined,
  contextCues?: readonly string[],
): string {
  const keys = neighbourKeys([
    ...(neighbours ?? []),
    ...(contextCues ?? []),
  ]).sort();
  const head = keys.slice(0, 8).join('+') || 'none';
  const sigPart = String(sig ?? 'CPT').trim().toUpperCase() || 'CPT';
  return `${sigPart}:${head}`;
}

/** Map key for a surface alias. Profile-merge aliases stay keyed by their retired NUID. */
export function surfaceAliasKey(scope: string, surface: string): string {
  return `surface:${scope}:${entityIdentityKey(surface)}`;
}

export interface PersonalNameCluster {
  key: string;
  id: string;
  canonical: string;
  members: string[];
  memberIds: string[];
  aliases: string[];
  reasons: EntityMergeReason[];
  count: number;
  personal: boolean;
}

export interface UncertainNamePair {
  name: string;
  other: string;
  reason: EntityMergeReason;
}

interface IdentityNode {
  index: number;
  id: string;
  name: string;
  originalName: string;
  sig?: string;
  neighbours: string[];
  personal: boolean;
  count: number;
  parent: number;
  reasons: EntityMergeReason[];
}

/**
 * Group mentions that are the same thing in context.
 * The same surface is not enough: conflicting neighbours or types stay apart,
 * and an unclear surname match is only a candidate.
 * Possessives and case fold to one surface, then still take this check.
 */
export function clusterPersonalNames(
  entries: readonly SurfaceName[],
  options?: { surname?: boolean; plural?: boolean },
): {
  clusters: PersonalNameCluster[];
  candidates: UncertainNamePair[];
} {
  const nodes: IdentityNode[] = [];
  for (const entry of entries) {
    const name = String(entry.name ?? '').trim();
    if (!name || !entityIdentityKey(name)) continue;
    const index = nodes.length;
    nodes.push({
      index,
      id: entry.id || String(index),
      name,
      originalName: name,
      sig: entry.sig,
      neighbours: neighbourKeys(entry.neighbours),
      personal: Boolean(entry.personal),
      count: entry.count && entry.count > 0 ? entry.count : 1,
      parent: index,
      reasons: stripTrailingPossessive(name) !== name ? ['possessive'] : [],
    });
  }

  const find = (index: number): number => {
    let cursor = index;
    while (nodes[cursor].parent !== cursor) cursor = nodes[cursor].parent;
    let compress = index;
    while (nodes[compress].parent !== cursor) {
      const next = nodes[compress].parent;
      nodes[compress].parent = cursor;
      compress = next;
    }
    return cursor;
  };
  const union = (left: number, right: number, reason: EntityMergeReason) => {
    const a = find(left);
    const b = find(right);
    if (a === b) {
      if (!nodes[a].reasons.includes(reason)) nodes[a].reasons.push(reason);
      return;
    }
    const keep = contentTokens(nodes[b].name).length > contentTokens(nodes[a].name).length ? b : a;
    const drop = keep === a ? b : a;
    nodes[drop].parent = keep;
    nodes[keep].count += nodes[drop].count;
    nodes[keep].personal = nodes[keep].personal || nodes[drop].personal;
    const keepSig = String(nodes[keep].sig ?? '').trim().toUpperCase();
    const dropSig = String(nodes[drop].sig ?? '').trim().toUpperCase();
    if ((!keepSig || keepSig === 'CPT' || keepSig === 'LOR') && dropSig && dropSig !== 'CPT' && dropSig !== 'LOR') {
      nodes[keep].sig = nodes[drop].sig;
    }
    for (const key of nodes[drop].neighbours) {
      if (!nodes[keep].neighbours.includes(key)) nodes[keep].neighbours.push(key);
    }
    for (const reasonItem of nodes[drop].reasons) {
      if (!nodes[keep].reasons.includes(reasonItem)) nodes[keep].reasons.push(reasonItem);
    }
    if (!nodes[keep].reasons.includes(reason)) nodes[keep].reasons.push(reason);
    nodes[keep].name =
      reason === 'plural'
        ? preferSingularCommonTitle(nodes[keep].name, nodes[drop].name, {
          personal: nodes[keep].personal,
          sig: nodes[keep].sig,
        })
        : preferClusterSurface(nodes[keep].name, nodes[drop].name);
  };

  const bySurface = new Map<string, number[]>();
  for (const node of nodes) {
    const key = entityIdentityKey(node.name);
    const list = bySurface.get(key) ?? [];
    list.push(node.index);
    bySurface.set(key, list);
  }
  for (const group of bySurface.values()) {
    if (group.length < 2) continue;
    let conflicted = false;
    const supported: Array<[number, number]> = [];
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const relation = relateMentionContext(nodes[group[i]], nodes[group[j]]);
        if (relation === 'conflict') conflicted = true;
        else if (relation === 'support') supported.push([group[i], group[j]]);
      }
    }
    const variantReason = (left: number, right: number): EntityMergeReason => {
      const possessive = nodes[left].reasons.includes('possessive') || nodes[right].reasons.includes('possessive');
      return possessive ? 'possessive' : 'accent-or-case';
    };
    const caseOrAccent = (left: number, right: number): boolean => {
      if (sigCompatibility(nodes[left].sig, nodes[right].sig) === 'conflict') return false;
      const a = stripTrailingPossessive(nodes[left].name).normalize('NFC');
      const b = stripTrailingPossessive(nodes[right].name).normalize('NFC');
      return a !== b;
    };
    if (!conflicted) {
      for (let i = 1; i < group.length; i += 1) union(group[0], group[i], variantReason(group[0], group[i]));
      continue;
    }
    for (const [left, right] of supported) union(left, right, variantReason(left, right));
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        if (caseOrAccent(group[i], group[j])) union(group[i], group[j], 'accent-or-case');
      }
    }
  }

  const candidates: UncertainNamePair[] = [];
  if (options?.plural !== false) {
    const byCommonLemma = new Map<string, number[]>();
    for (const node of nodes) {
      if (find(node.index) !== node.index) continue;
      const sigUpper = String(node.sig ?? '').trim().toUpperCase();
      if (node.personal || PERSON_SIGS.has(sigUpper) || isFullPersonalName(node.name)) continue;
      const lemmaKey = commonNounIdentityKey(node.name, { personal: false, sig: node.sig });
      if (!lemmaKey) continue;
      const list = byCommonLemma.get(lemmaKey) ?? [];
      list.push(node.index);
      byCommonLemma.set(lemmaKey, list);
    }
    for (const group of byCommonLemma.values()) {
      if (group.length < 2) continue;
      const distinctExact = new Set(group.map((idx) => entityIdentityKey(nodes[find(idx)].name)));
      if (distinctExact.size < 2) continue;
      for (let i = 0; i < group.length; i += 1) {
        for (let j = i + 1; j < group.length; j += 1) {
          const a = find(group[i]);
          const b = find(group[j]);
          if (a === b) continue;
          if (entityIdentityKey(nodes[a].name) === entityIdentityKey(nodes[b].name)) continue;
          const sigRel = sigCompatibility(nodes[a].sig, nodes[b].sig);
          if (sigRel === 'conflict') continue;
          const ctxRel = relateMentionContext(nodes[a], nodes[b]);
          if (ctxRel === 'support' || ctxRel === 'ambiguous' || sigRel === 'compatible') {
            union(a, b, 'plural');
          } else {
            const singular = preferSingularCommonTitle(nodes[a].name, nodes[b].name, {
              personal: false,
              sig: nodes[a].sig ?? nodes[b].sig,
            });
            const plural = singular === nodes[a].name ? nodes[b].name : nodes[a].name;
            if (!candidates.some((c) => c.reason === 'plural' && c.name === singular && c.other === plural)) {
              candidates.push({ name: singular, other: plural, reason: 'plural' });
            }
          }
        }
      }
    }
  }

  const allowSurname = options?.surname !== false;
  const fullBySurname = new Map<string, number[]>();
  if (!allowSurname) {
    const clustersEarly: PersonalNameCluster[] = [];
    const membersByRootEarly = new Map<number, IdentityNode[]>();
    for (const node of nodes) {
      const root = find(node.index);
      const list = membersByRootEarly.get(root) ?? [];
      list.push(node);
      membersByRootEarly.set(root, list);
    }
    for (const [root, group] of membersByRootEarly) {
      const canonical = nodes[root].name;
      const members: string[] = [];
      const memberIds: string[] = [];
      for (const node of group) {
        if (!members.includes(node.originalName)) members.push(node.originalName);
        memberIds.push(node.id);
      }
      const aliases: string[] = [];
      for (const member of members) {
        if (member !== canonical && !aliases.includes(member)) aliases.push(member);
      }
      clustersEarly.push({
        key: entityIdentityKey(canonical),
        id: nodes[root].id,
        canonical,
        members,
        memberIds,
        aliases,
        reasons: nodes[root].reasons,
        count: nodes[root].count,
        personal: nodes[root].personal,
      });
    }
    return { clusters: clustersEarly, candidates };
  }
  const HONORIFIC_TITLE_TOKENS = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'prof', 'sir', 'dame', 'lord', 'lady', 'captain', 'colonel', 'inspector']);
  for (const node of nodes) {
    if (find(node.index) !== node.index) continue;
    const rawParts = nameTokens(node.name);
    const isHonorificSurname =
      rawParts.length === 2 &&
      HONORIFIC_TITLE_TOKENS.has(rawParts[0].toLowerCase()) &&
      startsWithCapitalLetter(rawParts[1]);
    if (!node.personal || !isFullPersonalName(node.name) || isHonorificSurname) continue;
    const surname = entityIdentityKey(lastSurname(node.name));
    if (!surname) continue;
    const list = fullBySurname.get(surname) ?? [];
    list.push(node.index);
    fullBySurname.set(surname, list);
  }
  const fullByGivenName = new Map<string, number[]>();
  for (const node of nodes) {
    if (find(node.index) !== node.index) continue;
    if (!node.personal || !isFullPersonalName(node.name)) continue;
    const parts = contentTokens(node.name).filter((p) => p.length > 1);
    if (parts.length < 2) continue;
    if (HONORIFIC_TITLE_TOKENS.has(parts[0].toLowerCase())) continue;
    const given = entityIdentityKey(parts[0]);
    if (!given) continue;
    const list = fullByGivenName.get(given) ?? [];
    list.push(node.index);
    fullByGivenName.set(given, list);
  }
  for (const node of nodes) {
    if (find(node.index) !== node.index) continue;
    const rawParts = nameTokens(node.name);
    const isHonorificSurname =
      rawParts.length === 2 &&
      HONORIFIC_TITLE_TOKENS.has(rawParts[0].toLowerCase()) &&
      startsWithCapitalLetter(rawParts[1]);
    if (!node.personal || (isFullPersonalName(node.name) && !isHonorificSurname)) continue;
    const tokens = isHonorificSurname ? [rawParts[1]] : contentTokens(node.name);
    if (tokens.length !== 1 || tokens[0].length < 3) continue;
    if (!startsWithCapitalLetter(tokens[0]) && !startsWithCapitalLetter(node.name)) continue;
    const keyTok = entityIdentityKey(tokens[0]);
    const fulls = (fullBySurname.get(keyTok) ?? []).filter((index) => find(index) === index && index !== node.index);
    if (fulls.length > 0) {
      const supported = fulls.filter((index) => {
        if (sigCompatibility(node.sig, nodes[index].sig) === 'conflict') return false;
        if (fulls.length === 1) return true;
        return relateMentionContext(node, nodes[index]) === 'support';
      });
      if (supported.length === 1) {
        union(node.index, supported[0], 'surname-full-name');
        continue;
      }
      for (const index of fulls) {
        if (relateMentionContext(node, nodes[index]) === 'conflict') continue;
        candidates.push({ name: node.name, other: nodes[index].name, reason: 'surname-full-name' });
      }
      continue;
    }
    if (!isHonorificSurname) {
      const givenMatches = (fullByGivenName.get(keyTok) ?? []).filter((index) => find(index) === index && index !== node.index);
      if (givenMatches.length === 1) {
        const target = givenMatches[0];
        if (
          sigCompatibility(node.sig, nodes[target].sig) !== 'conflict' &&
          relateMentionContext(node, nodes[target]) !== 'conflict'
        ) {
          union(node.index, target, 'surname-full-name');
        }
      }
    }
  }

  const clusters: PersonalNameCluster[] = [];
  const membersByRoot = new Map<number, IdentityNode[]>();
  for (const node of nodes) {
    const root = find(node.index);
    const list = membersByRoot.get(root) ?? [];
    list.push(node);
    membersByRoot.set(root, list);
  }
  for (const [root, group] of membersByRoot) {
    const canonical = nodes[root].name;
    const members: string[] = [];
    const memberIds: string[] = [];
    for (const node of group) {
      if (!members.includes(node.originalName)) members.push(node.originalName);
      memberIds.push(node.id);
    }
    const aliases: string[] = [];
    for (const member of members) {
      if (member !== canonical && !aliases.includes(member)) aliases.push(member);
    }
    clusters.push({
      key: entityIdentityKey(canonical),
      id: nodes[root].id,
      canonical,
      members,
      memberIds,
      aliases,
      reasons: nodes[root].reasons,
      count: nodes[root].count,
      personal: nodes[root].personal,
    });
  }
  return { clusters, candidates };
}

const DERIVED_SUFFIXES = ['ian', 'ean', 'esque', 'ist'];

/**
 * Pairs that look related but are not safe to fuse: plurals and derived adjectives.
 * Deeper merging belongs to the sleep cycle.
 */
export function uncertainSurfacePairs(names: readonly string[]): UncertainNamePair[] {
  const byKey = new Map<string, string>();
  for (const raw of names) {
    const name = String(raw ?? '').trim();
    const key = entityIdentityKey(name);
    if (!name || !key || key.includes(' ')) continue;
    if (!byKey.has(key)) byKey.set(key, name);
  }
  const pairs: UncertainNamePair[] = [];
  for (const [key, name] of byKey) {
    const stem = singularizeCommonNounWord(key);
    if (stem && stem !== key && byKey.has(stem)) {
      pairs.push({ name: byKey.get(stem)!, other: name, reason: 'plural' });
    }
    for (const suffix of DERIVED_SUFFIXES) {
      if (!key.endsWith(suffix) || key.length <= suffix.length + 2) continue;
      const root = key.slice(0, -suffix.length);
      const other = byKey.get(root);
      if (!other) continue;
      pairs.push({ name: other, other: name, reason: 'derived-name' });
    }
  }
  return pairs;
}
