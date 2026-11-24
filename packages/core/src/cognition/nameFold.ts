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
