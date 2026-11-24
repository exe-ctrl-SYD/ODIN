// @target: /packages/core/src/cognition/nameFold.ts [new file] | @lang: typescript | @theory: Unicode Normalization
// @intent: Fold accent and case variants of a name onto one identity key, and pick the clearest written form.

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

/** support: context agrees. conflict: context disagrees. ambiguous: not enough to choose. */
export function relateMentionContext(
  left: { sig?: string; neighbours?: readonly string[] },
  right: { sig?: string; neighbours?: readonly string[] },
): 'support' | 'conflict' | 'ambiguous' {
  if (sigCompatibility(left.sig, right.sig) === 'conflict') return 'conflict';
  const a = neighbourKeys(left.neighbours);
  const b = neighbourKeys(right.neighbours);
  if (a.length > 0 && b.length > 0) {
    const rightSet = new Set(b);
    return a.some((key) => rightSet.has(key)) ? 'support' : 'conflict';
  }
  return 'ambiguous';
}

/** Scope key so the same surface can name different cards in different contexts. */
export function mentionScope(sig: string | undefined, neighbours: readonly string[] | undefined): string {
  const keys = neighbourKeys(neighbours).sort();
  const head = keys.slice(0, 6).join('+') || 'none';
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
export function clusterPersonalNames(entries: readonly SurfaceName[], options?: { surname?: boolean }): {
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
    if (!nodes[keep].sig && nodes[drop].sig) nodes[keep].sig = nodes[drop].sig;
    for (const key of nodes[drop].neighbours) {
      if (!nodes[keep].neighbours.includes(key)) nodes[keep].neighbours.push(key);
    }
    for (const reasonItem of nodes[drop].reasons) {
      if (!nodes[keep].reasons.includes(reasonItem)) nodes[keep].reasons.push(reasonItem);
    }
    if (!nodes[keep].reasons.includes(reason)) nodes[keep].reasons.push(reason);
    nodes[keep].name = preferClusterSurface(nodes[keep].name, nodes[drop].name);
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
        if (!members.includes(node.name)) members.push(node.name);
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
  for (const node of nodes) {
    if (find(node.index) !== node.index) continue;
    if (!node.personal || !isFullPersonalName(node.name)) continue;
    const surname = entityIdentityKey(lastSurname(node.name));
    if (!surname) continue;
    const list = fullBySurname.get(surname) ?? [];
    list.push(node.index);
    fullBySurname.set(surname, list);
  }
  for (const node of nodes) {
    if (find(node.index) !== node.index) continue;
    if (!node.personal || isFullPersonalName(node.name)) continue;
    const tokens = contentTokens(node.name);
    if (tokens.length !== 1 || tokens[0].length < 3) continue;
    if (!startsWithCapitalLetter(tokens[0]) && !startsWithCapitalLetter(node.name)) continue;
    const fulls = (fullBySurname.get(entityIdentityKey(node.name)) ?? []).filter((index) => find(index) === index);
    if (fulls.length === 0) continue;
    const supported = fulls.filter((index) => {
      if (sigCompatibility(node.sig, nodes[index].sig) === 'conflict') return false;
      const relation = relateMentionContext(node, nodes[index]);
      if (relation === 'support') return true;
      // The only full name in this document, and the type does not clash.
      return fulls.length === 1;
    });
    const conflicted = fulls.filter((index) => sigCompatibility(node.sig, nodes[index].sig) === 'conflict' || relateMentionContext(node, nodes[index]) === 'conflict');
    if (supported.length === 1) {
      union(node.index, supported[0], 'surname-full-name');
      continue;
    }
    for (const index of fulls) {
      if (relateMentionContext(node, nodes[index]) === 'conflict') continue;
      candidates.push({ name: node.name, other: nodes[index].name, reason: 'surname-full-name' });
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
      if (!members.includes(node.name)) members.push(node.name);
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

function isRegularPlural(longer: string, shorter: string): boolean {
  if (longer === `${shorter}s` && !shorter.endsWith('s')) return true;
  if (longer === `${shorter}es`) return true;
  if (shorter.endsWith('y') && longer === `${shorter.slice(0, -1)}ies`) return true;
  return false;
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
    let stem = '';
    if (key.endsWith('ies') && key.length > 4) stem = `${key.slice(0, -3)}y`;
    else if (key.endsWith('es') && key.length > 4) stem = key.slice(0, -2);
    else if (key.endsWith('s') && !key.endsWith('ss') && key.length > 3) stem = key.slice(0, -1);
    if (stem && byKey.has(stem) && isRegularPlural(key, stem)) {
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
