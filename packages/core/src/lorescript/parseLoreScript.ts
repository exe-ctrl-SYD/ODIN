/**
 * parseLoreScript — lightweight, pure-function token parser for LoreScript syntax.
 *
 * Mirrors the token set defined in the Python lorescript.py module so
 * both surfaces (canvas renderer + backend extractor) stay in sync with
 * the same grammar.
 *
 * Token priority (high → low):
 *   macro_block    ::name:: … ::end::          (two-pass, pre-scan)
 *   sequence       @Sequence(...)
 *   typed_entity   @Type:[Name]
 *   formula        $Key = { expr }
 *   variable_decl  $Name = [value]
 *   embed          ![[Name]]                   (must precede task)
 *   roll_table     ||Table Name||
 *   relationship   [[A]] >>type>> [[B]]        (must precede entity-link)
 *   entity-link    [[Entity]]
 *   targeted_stat  {[[Entity]].Stat}           (must precede stat)
 *   tracker        [Label: N / Bound(dN)]
 *   dialogue       ? "Quote" -> [Action]
 *   conditional    ?[Condition] -> [Action]
 *   attribute_block (|key: val, ...|)
 *   stat           {Stat}
 *   local_var_assign %VarName% = [value/formula]  (must precede variable)
 *   variable       %Variable%
 *   tag            #category/sub-tag  or  #tag
 *   task           ![Task]
 *   plain          everything else
 *
 * The function is stateless and produces a stable reference when the
 * input string has not changed — wrap in useMemo keyed on the raw string.
 */

export type LoreToken =
  | { kind: 'plain';             text: string }
  | { kind: 'entity';            label: string; raw: string }
  | { kind: 'stat';              label: string; raw: string }
  | { kind: 'variable';          label: string; raw: string }
  | { kind: 'task';              label: string; raw: string }
  | { kind: 'relationship';      source: string; relType: string; target: string; direction: 'forward' | 'reverse' | 'bidirectional'; axis?: string; raw: string }
  | { kind: 'variable_decl';     name: string; value: string; raw: string }
  | { kind: 'formula';           name: string; expr: string; deps: string[]; raw: string }
  | { kind: 'tracker';           label: string; current: number; ceilingExpr: string; dieFace: number | null; raw: string }
  | { kind: 'sequence';          seqType: 'loop' | 'linear'; rangeStart: number; rangeEnd: number; order: 'ascending' | 'descending'; rawParams: string; raw: string }
  // ── V2.0 additions ───────────────────────────────────────────────────────────
  | { kind: 'spatial_coord';     x: number; y: number; z: number; raw: string }
  | { kind: 'typed_entity';      typeName: string; label: string; raw: string }
  | { kind: 'attribute_block';   attributes: Record<string, string>; raw: string }
  | { kind: 'embed';             label: string; raw: string }
  | { kind: 'container_chain';   chain: string[]; raw: string }
  | { kind: 'tag';               tag: string; raw: string }
  | { kind: 'targeted_stat';     entityLabel: string; statName: string; raw: string }
  | { kind: 'local_var_assign';  name: string; value: string; raw: string }
  | { kind: 'spatial_spawn';     template: string; x: number; y: number; z: number; tags?: string[]; raw: string }
  | { kind: 'spatial_define';    areaName: string; raw: string }
  | { kind: 'macro_block';       name: string; body: string; children: LoreToken[]; raw: string }
  | { kind: 'conditional';       condition: string; action: string; raw: string }
  | { kind: 'dialogue';          quote: string; action: string; raw: string }
  | { kind: 'tbd';               hint?: string; raw: string }
  | { kind: 'roll_table';        tableName: string; raw: string };

// ── Master regex — inline token scanner ─────────────────────────────────────
//
// Group assignments (1-based):
//  1  @Sequence(...)
//  2  @Type:[Name]                typed entity (3: type, 4: label)
//  5  $Name = { expr }            formula
//  6  $Name = [value]             variable declaration
//  7  ![[Parent]] contains: ...   container chain
//  8  ![[Name]]                   embed
//  9  ||Table Name||              roll table (10: tableName)
// 11  [[A]] >>type>> [[B]]        relationship triple
// 12  [[Entity]]                  solo entity link
// 13  {[[Entity]].Stat}           targeted stat (14: entityLabel, 15: statName)
// 16  [Label: N / Bound(dN)]      tracker
// 17  ? "Quote" -> [Action]       dialogue trigger (18: quote, 19: action)
// 20  ?[Condition] -> [Action]    conditional trigger (21: condition, 22: action)
// 23  (|…|)                       attribute block
// 24  {Stat}                      plain stat
// 25  %VarName% = [value]         local variable assignment
// 26  %Variable%                  variable reference
// 27  #tag or #cat/sub-tag        classification tag
// 28  ![Task]                     task
// 29  @(x, y, z)                  spatial coord
// 30  DEFINE AREA                 spatial define
// 31  SPAWN                       spatial spawn
// 32  [TBD] or [TBD: Hint]        tbd (33: hint)
//
const TOKEN_RE = new RegExp(
  '(' + '@Sequence\\([^)\\n]+\\)' + ')' +
  '|(' + '@([A-Za-z_][A-Za-z0-9_]*):\\[([^\\]\\n]+)\\]' + ')' +
  '|(' + '\\$[A-Za-z_][A-Za-z0-9_]*\\s*=\\s*\\{[^{}\\n]+\\}' + ')' +
  '|(' + '\\$[A-Za-z_][A-Za-z0-9_]*\\s*=\\s*\\[[^\\]\\n]*\\]' + ')' +
  '|(' + '!\\[\\[[^\\]\\[\\n]+\\]\\](?:\\s*contains:\\s*!\\[\\[[^\\]\\[\\n]+\\]\\])+' + ')' +
  '|(' + '!\\[\\[[^\\]\\[\\n]+\\]\\]' + ')' +
  '|(' + '\\|\\|([^|\\n]+)\\|\\|' + ')' +
  '|(' + '\\[\\[[^\\]\\[\\n]+\\]\\]\\s*(?:<<|>>)\\s*(?:[A-Za-z]+:)?(?:[\\w][\\w -]{0,62}[\\w]|[\\w])\\s*(?:<<|>>)\\s*\\[\\[[^\\]\\[\\n]+\\]\\]' + ')' +
  '|(' + '\\[\\[[^\\]\\[\\n]+\\]\\]' + ')' +
  '|(' + '\\{\\[\\[([^\\]\\[\\n]+)\\]\\]\\.([A-Za-z_][A-Za-z0-9_]*)\\}' + ')' +
  '|(' + '\\[[^\\[\\]:\\n/]+:\\s*-?\\d+\\s*\\/\\s*(?:\\d+|\\$[A-Za-z_][A-Za-z0-9_]*)(?:\\(d\\d+\\))?\\]' + ')' +
  '|(' + '\\?\\s*"([^"\\n]*)"\\s*->\\s*\\[([\\s\\S]*?)\\]' + ')' +
  '|(' + '\\?\\s*\\[([\\s\\S]*?)\\]\\s*->\\s*\\[([\\s\\S]*?)\\]' + ')' +
  '|(' + '\\(\\|[\\s\\S]*?\\|\\)' + ')' +
  '|(' + '\\{[^{}\\n]+\\}' + ')' +
  '|(' + '%[A-Za-z_][A-Za-z0-9_ -]{0,62}[A-Za-z0-9_]%\\s*=\\s*\\[[^\\]\\n]*\\]' + ')' +
  '|(' + '%[A-Za-z_][A-Za-z0-9_ -]{0,62}[A-Za-z0-9_]%' + ')' +
  '|(' + '#[A-Za-z0-9_][A-Za-z0-9_/-]*' + ')' +
  '|(' + '!\\[[^\\]\\n]+\\]' + ')' +
  '|(' + '@\\(\\s*-?\\d+(?:\\.\\d+)?\\s*,\\s*-?\\d+(?:\\.\\d+)?(?:\\s*,\\s*-?\\d+(?:\\.\\d+)?)?\\s*\\)' + ')' +
  '|(' + 'DEFINE\\s+AREA\\s+[A-Za-z0-9_ -]+' + ')' +
  '|(' + 'SPAWN\\s+\\{[^{}]+\\}\\s+AT\\s+\\(\\s*-?\\d+(?:\\.\\d+)?\\s*,\\s*-?\\d+(?:\\.\\d+)?(?:\\s*,\\s*-?\\d+(?:\\.\\d+)?)?\\s*\\)(?:\\s+TAGS\\s+\\[[^\\]]+\\])?' + ')' +
  '|(' + '\\[TBD(?:\\s*:\\s*([^\\]\\n]+))?\\]' + ')',
  'gi',
);

const SPAWN_RE = /^SPAWN\s+\{([^{}]+)\}\s+AT\s+\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*,\s*(-?\d+(?:\.\d+)?))?\s*\)(?:\s+TAGS\s+\[(.*?)\])?$/i;
const DEFINE_AREA_RE = /^DEFINE\s+AREA\s+([A-Za-z0-9_ -]+)$/i;

// ── Detail extractors ────────────────────────────────────────────────────────

// Relationship triple (optional axis: prefix in v5.0 e.g. >>causal:triggers>>)
const REL_DETAIL_RE = /^\[\[([^\]\[\n]+)\]\]\s*(<<|>>)\s*(?:([A-Za-z]+):)?([\w][\w -]{0,62}[\w]|[\w])\s*(<<|>>)\s*\[\[([^\]\[\n]+)\]\]$/;

// Formula: $Name = { expr }
const FORMULA_RE = /^\$([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\{([^{}\n]+)\}$/;
const FORMULA_HELPERS = new Set(['floor', 'ceil', 'round', 'abs', 'min', 'max', 'clamp', 'mod', 'tbd', 'isqrt']);

function formulaDependencies(expr: string): string[] {
  const withoutTbd = expr.replace(/\[TBD(?:\s*:\s*[^\]\n]+)?\]/gi, '');
  const withoutDice = withoutTbd.replace(/(?<![A-Za-z0-9_])(?:\d+)?d\d+\b/gi, '');
  const matches = withoutDice.match(/\$?[A-Za-z_][A-Za-z0-9_]*/g) || [];
  const seen = new Set<string>();
  const dependencies: string[] = [];
  for (const match of matches) {
    const name = match.replace(/^\$/, '');
    const key = name.toLowerCase();
    if (!FORMULA_HELPERS.has(key) && !seen.has(key)) {
      seen.add(key);
      dependencies.push(name);
    }
  }
  return dependencies;
}

// Variable declaration: $Name = [value]
const VAR_DECL_RE = /^\$([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\[([^\]\n]*)\]$/;

// Tracker: [Label: N / Bound(dN)]
const TRACKER_RE = /^\[([^\[\]:\n/]+):\s*(-?\d+)\s*\/\s*((?:\d+|\$[A-Za-z_][A-Za-z0-9_]*)(?:\(d(\d+)\))?)\]$/;

// Local var assignment: %Name% = [value]
const LOCAL_VAR_RE = /^%([A-Za-z_][A-Za-z0-9_ -]{0,62}[A-Za-z0-9_])%\s*=\s*\[([^\]\n]*)\]$/;

// @Sequence params: key: value, ...
const SEQ_PARAM_RE = /([A-Za-z_][A-Za-z0-9_]*):\s*([^,)]+)/g;

// Macro block (two-pass pre-scan — multiline)
const MACRO_BLOCK_RE = /::([^:\n]+)::([\s\S]*?)::end::/g;

// Attribute block body: key: value pairs separated by commas
function parseAttributeBody(raw: string): Record<string, string> | null {
  const body = raw.slice(2, -2).trim();
  if (!body) return {};
  
  const attrRegex = /(?:^|,)\s*([A-Za-z_][A-Za-z0-9_ -]*)\s*:/g;
  const matches: { key: string; index: number; matchLength: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(body)) !== null) {
    matches.push({ key: m[1].trim(), index: m.index, matchLength: m[0].length });
  }

  if (matches.length === 0) return null;

  const attrs: Record<string, string> = {};
  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const next = matches[i + 1];
    
    const valStart = current.index + current.matchLength;
    const valEnd = next ? next.index : body.length;
    
    attrs[current.key] = body.slice(valStart, valEnd).trim();
  }
  return attrs;
}

function parseSequenceParams(raw: string): Pick<Extract<LoreToken, { kind: 'sequence' }>, 'seqType' | 'rangeStart' | 'rangeEnd' | 'order'> {
  const params: Record<string, string> = {};
  let m: RegExpExecArray | null;
  SEQ_PARAM_RE.lastIndex = 0;
  while ((m = SEQ_PARAM_RE.exec(raw)) !== null) {
    params[m[1].trim()] = m[2].trim();
  }
  const seqType = params['type'] === 'linear' ? 'linear' : 'loop';
  const order = params['order'] === 'descending' ? 'descending' : 'ascending';
  let rangeStart = 0;
  let rangeEnd = 8;
  const rangeStr = params['range'] ?? '0-8';
  const rangeParts = rangeStr.split('-');
  if (rangeParts.length === 2) {
    const s = parseInt(rangeParts[0], 10);
    const e = parseInt(rangeParts[1], 10);
    // parseInt accepts arbitrarily long digit strings, but the resulting
    // JavaScript number may be Infinity. Tokens must remain JSON-safe.
    if (Number.isFinite(s)) rangeStart = s;
    if (Number.isFinite(e)) rangeEnd = e;
  }
  return { seqType, rangeStart, rangeEnd, order };
}

// ── Reserved context variable names (surfaced for callers) ───────────────────
export const RESERVED_CONTEXT_VARS = new Set(['Actor', 'Target', 'Self']);

export function isReservedContextVar(label: string): boolean {
  return RESERVED_CONTEXT_VARS.has(label);
}

// ── Main parser ──────────────────────────────────────────────────────────────

/**
 * parseLoreScriptInner — runs the master TOKEN_RE over a span of text,
 * returning tokens. Does NOT handle macro blocks (they are pre-extracted).
 */
function parseLoreScriptInner(text: string): LoreToken[] {
  if (!text) return [];

  const tokens: LoreToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  TOKEN_RE.lastIndex = 0;

  while ((match = TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'plain', text: text.slice(lastIndex, match.index) });
    }
    lastIndex = match.index + match[0].length;
    const raw = match[0];

    if (match[1]) {
      // ── @Sequence(...) ───────────────────────────────────────────────────
      const inner = raw.slice('@Sequence('.length, -1);
      const seqParsed = parseSequenceParams(inner);
      tokens.push({ kind: 'sequence', ...seqParsed, rawParams: inner.trim(), raw });

    } else if (match[2]) {
      // ── @Type:[Name]  typed entity ───────────────────────────────────────
      // Groups 3 and 4 are inner captures inside group 2's alternation.
      const typeName = match[3] ?? '';
      const label = match[4] ?? '';
      tokens.push({ kind: 'typed_entity', typeName: typeName.trim(), label: label.trim(), raw });

    } else if (match[5]) {
      // ── $Name = { expr }  formula ────────────────────────────────────────
      const parts = FORMULA_RE.exec(raw.trim());
      if (!parts) {
        tokens.push({ kind: 'plain', text: raw });
      } else {
        const [, name, expr] = parts;
        const deps = formulaDependencies(expr);
        tokens.push({ kind: 'formula', name: name.trim(), expr: expr.trim(), deps, raw });
      }

    } else if (match[6]) {
      // ── $Name = [value]  variable declaration ────────────────────────────
      const parts = VAR_DECL_RE.exec(raw.trim());
      if (!parts) {
        tokens.push({ kind: 'plain', text: raw });
      } else {
        tokens.push({ kind: 'variable_decl', name: parts[1].trim(), value: parts[2].trim(), raw });
      }


    } else if (match[7]) {
      // ── ![[Parent]] contains: ![[Child]]  container_chain ────────────────────────────
      const chain = [];
      const splitRegex = /!\[\[([^\]\[\n]+)\]\]/g;
      let m2;
      while ((m2 = splitRegex.exec(raw)) !== null) {
        chain.push(m2[1].trim());
      }
      tokens.push({ kind: 'container_chain', chain, raw });

    } else if (match[8]) {
      // ── ![[Name]]  embed ─────────────────────────────────────────────────
      const label = raw.slice(3, -2).trim(); // strip ![[ and ]]
      tokens.push({ kind: 'embed', label, raw });

    } else if (match[9]) {
      // ── ||Table Name||  roll table ───────────────────────────────────────
      const tableName = match[10] ?? raw.slice(2, -2);
      tokens.push({ kind: 'roll_table', tableName: tableName.trim(), raw });

    } else if (match[11]) {
      // ── Relationship triple ──────────────────────────────────────────────
      const parts = REL_DETAIL_RE.exec(raw);
      if (!parts) {
        tokens.push({ kind: 'plain', text: raw });
      } else {
        const [, src, openArrow, axisOpt, relType, closeArrow, tgt] = parts;
        if (openArrow === '>>' && closeArrow === '<<') {
          tokens.push({ kind: 'plain', text: raw });
        } else {
          const direction =
            openArrow === '>>' ? 'forward'
            : closeArrow === '<<' ? 'reverse'
            : 'bidirectional';
          const cleanAxis = axisOpt ? axisOpt.trim().toLowerCase() : undefined;
          tokens.push({
            kind: 'relationship',
            source: src.trim(),
            relType: relType.trim(),
            target: tgt.trim(),
            direction,
            ...(cleanAxis ? { axis: cleanAxis } : {}),
            raw,
          });
        }
      }

    } else if (match[12]) {
      // ── [[Entity]]  solo entity link ─────────────────────────────────────
      tokens.push({ kind: 'entity', label: raw.slice(2, -2).trim(), raw });

    } else if (match[13]) {
      // ── {[[Entity]].Stat}  targeted stat ─────────────────────────────────
      const entityLabel = match[14] ?? '';
      const statName = match[15] ?? '';
      tokens.push({ kind: 'targeted_stat', entityLabel: entityLabel.trim(), statName: statName.trim(), raw });

    } else if (match[16]) {
      // ── [Label: N / Bound]  tracker ──────────────────────────────────────
      const parts = TRACKER_RE.exec(raw);
      if (!parts) {
        tokens.push({ kind: 'plain', text: raw });
      } else {
        const label = parts[1].trim();
        const current = parseInt(parts[2], 10);
        const ceilingFull = parts[3];
        const dieFace = parts[4] ? parseInt(parts[4], 10) : null;
        const ceilingExpr = ceilingFull.replace(/\(d\d+\)$/, '').trim();
        const staticCeiling = /^\d/.test(ceilingExpr) ? parseFloat(ceilingExpr) : null;
        if (
          !Number.isFinite(current) ||
          (dieFace !== null && !Number.isFinite(dieFace)) ||
          (staticCeiling !== null && !Number.isFinite(staticCeiling))
        ) {
          tokens.push({ kind: 'plain', text: raw });
        } else {
          tokens.push({ kind: 'tracker', label, current, ceilingExpr, dieFace, raw });
        }
      }

    } else if (match[17]) {
      // ── ? "Quote" -> [Action]  dialogue trigger ───────────────────────────
      const quote = match[18] ?? '';
      const action = match[19] ?? '';
      tokens.push({ kind: 'dialogue', quote: quote.trim(), action: action.trim(), raw });

    } else if (match[20]) {
      // ── ?[Condition] -> [Action]  conditional trigger ─────────────────────
      const condition = match[21] ?? '';
      const action = match[22] ?? '';
      tokens.push({ kind: 'conditional', condition: condition.trim(), action: action.trim(), raw });

    } else if (match[23]) {
      // ── (|key: val|)  attribute block ──────────────────────────────────────
      const attrs = parseAttributeBody(raw) ?? {};
      tokens.push({ kind: 'attribute_block', attributes: attrs, raw });

    } else if (match[24]) {
      // ── {Stat}  plain stat ───────────────────────────────────────────────
      tokens.push({ kind: 'stat', label: raw.slice(1, -1).trim(), raw });

    } else if (match[25]) {
      // ── %VarName% = [value]  local variable assignment ───────────────────
      const parts = LOCAL_VAR_RE.exec(raw);
      if (!parts) {
        tokens.push({ kind: 'plain', text: raw });
      } else {
        tokens.push({ kind: 'local_var_assign', name: parts[1].trim(), value: parts[2].trim(), raw });
      }

    } else if (match[26]) {
      // ── %Variable%  variable reference ───────────────────────────────────
      tokens.push({ kind: 'variable', label: raw.slice(1, -1).trim(), raw });

    } else if (match[27]) {
      // ── #tag  classification tag ─────────────────────────────────────────
      tokens.push({ kind: 'tag', tag: raw.slice(1).trim(), raw });

    } else if (match[28]) {
      // ── ![Task]  task ────────────────────────────────────────────────────
      tokens.push({ kind: 'task', label: raw.slice(2, -1).trim(), raw });

    } else if (match[29]) {
      // ── @(x, y, z)  spatial_coord ────────────────────────────────────────
      const inner = raw.slice(2, -1);
      const parts = inner.split(',').map(p => parseFloat(p.trim()));
      tokens.push({ kind: 'spatial_coord', x: parts[0] ?? 0, y: parts[1] ?? 0, z: parts[2] ?? 0, raw });

    } else if (match[30]) {
      // ── DEFINE AREA  spatial_define ──────────────────────────────────────
      const parts = DEFINE_AREA_RE.exec(raw);
      if (parts) {
        tokens.push({ kind: 'spatial_define', areaName: parts[1].trim(), raw });
      } else {
        tokens.push({ kind: 'plain', text: raw });
      }

    } else if (match[31]) {
      // ── SPAWN  spatial_spawn ─────────────────────────────────────────────
      const parts = SPAWN_RE.exec(raw);
      if (parts) {
        const template = parts[1].trim();
        const x = parseFloat(parts[2]);
        const y = parseFloat(parts[3]);
        const z = parts[4] ? parseFloat(parts[4]) : 0;
        const tags = parts[5] ? parts[5].split(',').map(t => t.trim()) : undefined;
        tokens.push({ kind: 'spatial_spawn', template, x, y, z, tags, raw });
      } else {
        tokens.push({ kind: 'plain', text: raw });
      }

    } else if (match[32]) {
      // ── [TBD] or [TBD: Hint] ─────────────────────────────────────────────
      const hint = match[33] ? match[33].trim() : undefined;
      tokens.push({ kind: 'tbd', hint, raw });
    }
  }

  if (lastIndex < text.length) {
    tokens.push({ kind: 'plain', text: text.slice(lastIndex) });
  }

  return tokens;
}

export function parseLoreScript(text: string): LoreToken[] {
  if (!text) return [];

  // ── Pass 1: extract macro blocks ──────────────────────────────────────────
  // Macro blocks span multiple lines so they must be extracted before the
  // single-line TOKEN_RE scan. We scan for ::name::…::end:: spans, emit a
  // macro_block token for each, and replace the matched span with whitespace
  // of equal byte-length so that character positions of surrounding tokens
  // remain stable and plain-text gaps are correctly captured.

  const macroBlocks: { start: number; end: number; token: Extract<LoreToken, { kind: 'macro_block' }> }[] = [];

  MACRO_BLOCK_RE.lastIndex = 0;
  let macroMatch: RegExpExecArray | null;
  while ((macroMatch = MACRO_BLOCK_RE.exec(text)) !== null) {
    const name = macroMatch[1].trim();
    const body = macroMatch[2];
    const raw = macroMatch[0];
    const children = parseLoreScriptInner(body);
    macroBlocks.push({
      start: macroMatch.index,
      end: macroMatch.index + raw.length,
      token: { kind: 'macro_block', name, body, children, raw },
    });
  }

  if (macroBlocks.length === 0) {
    return parseLoreScriptInner(text);
  }

  // Build result interleaving inline tokens with macro blocks.
  const tokens: LoreToken[] = [];
  let cursor = 0;

  for (const block of macroBlocks) {
    // Parse inline tokens in the text before this macro block.
    if (block.start > cursor) {
      const slice = text.slice(cursor, block.start);
      for (const t of parseLoreScriptInner(slice)) {
        if (t.kind !== 'plain') {
          tokens.push(t);
        } else if (t.text.trim()) {
          tokens.push(t);
        }
      }
    }
    tokens.push(block.token);
    cursor = block.end;
  }

  // Parse any trailing text after the last macro block.
  if (cursor < text.length) {
    const slice = text.slice(cursor);
    for (const t of parseLoreScriptInner(slice)) {
      if (t.kind !== 'plain') {
        tokens.push(t);
      } else if (t.text.trim()) {
        tokens.push(t);
      }
    }
  }

  return tokens;
}
