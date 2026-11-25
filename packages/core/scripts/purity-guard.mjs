// @target: /packages/core/scripts/purity-guard.mjs [new file] | @lang: javascript | @theory: Automata Theory
// @intent: Fails the core build when source uses browser globals, the wall clock, or imports anything other than its own files and zod.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const coreRoot = path.resolve(here, '..');
export const coreSrc = path.join(coreRoot, 'src');

const BANNED_GLOBALS = [
  { id: 'localStorage', re: /\blocalStorage\b/g },
  { id: 'window', re: /\bwindow\b/g },
  { id: 'fetch', re: /\bfetch\b/g },
  { id: 'Math.random', re: /\bMath\s*\.\s*random\b/g },
  { id: 'Date.now', re: /\bDate\s*\.\s*now\b/g },
  { id: 'new Date', re: /\bnew\s+Date\s*\(/g },
  { id: 'process', re: /\bprocess\b/g },
  { id: 'globalThis', re: /\bglobalThis\b/g },
  { id: 'performance.now', re: /\bperformance\s*\.\s*now\b/g },
  { id: 'setTimeout', re: /\bsetTimeout\b/g },
  { id: 'setInterval', re: /\bsetInterval\b/g },
];

const SUPPRESSION = /\b(?:eslint-disable|eslint-disable-next-line|eslint-disable-line|@ts-ignore|@ts-nocheck|@ts-expect-error|biome-ignore|oxlint-disable|purity-ignore)\b/g;

/**
 * Replace comments and string contents with spaces, keeping newlines, so
 * searches still line up with the original file. Template-literal holes stay
 * visible because they are code.
 */
export function maskNonCode(source) {
  const chars = [...source];
  let i = 0;
  const blank = (at) => {
    if (chars[at] !== '\n') chars[at] = ' ';
  };
  while (i < chars.length) {
    const c = chars[i];
    const next = chars[i + 1];
    if (c === '/' && next === '/') {
      while (i < chars.length && chars[i] !== '\n') blank(i++);
      continue;
    }
    if (c === '/' && next === '*') {
      blank(i++);
      blank(i++);
      while (i < chars.length && !(chars[i] === '*' && chars[i + 1] === '/')) blank(i++);
      if (i < chars.length) blank(i++);
      if (i < chars.length) blank(i++);
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const quote = c;
      blank(i++);
      while (i < chars.length) {
        if (chars[i] === '\\') {
          blank(i++);
          if (i < chars.length) blank(i++);
          continue;
        }
        if (quote === '`' && chars[i] === '$' && chars[i + 1] === '{') {
          i += 2;
          let depth = 1;
          while (i < chars.length && depth > 0) {
            if (chars[i] === '{') depth += 1;
            else if (chars[i] === '}') depth -= 1;
            if (depth > 0) i += 1;
          }
          if (i < chars.length && chars[i] === '}') i += 1;
          continue;
        }
        if (chars[i] === quote) {
          blank(i++);
          break;
        }
        blank(i++);
      }
      continue;
    }
    i += 1;
  }
  return chars.join('');
}

function lineOf(source, index) {
  return source.slice(0, index).split('\n').length;
}

function importSpecifiers(source) {
  const specs = [];
  const patterns = [
    /\b(?:import|export)\b[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /(^|\n)\s*import\s*['"]([^'"]+)['"]/g,
  ];
  for (const re of patterns) {
    re.lastIndex = 0;
    let match;
    while ((match = re.exec(source))) {
      const specifier = match[match.length - 1];
      specs.push({ specifier, index: match.index });
    }
  }
  return specs;
}

function describeImport(specifier, filename) {
  if (specifier === 'zod' || specifier.startsWith('zod/')) return null;
  if (
    specifier === 'react' ||
    specifier.startsWith('react/') ||
    specifier === 'react-dom' ||
    specifier.startsWith('react-dom/')
  ) {
    return `banned react import "${specifier}"`;
  }
  if (
    specifier === '@workspace/play' ||
    specifier.startsWith('@workspace/play/') ||
    specifier.includes('/packages/play') ||
    specifier === 'play'
  ) {
    return `core cannot import play ("${specifier}")`;
  }
  if (specifier.startsWith('.')) {
    const base = path.resolve(path.dirname(filename), specifier);
    const candidates = [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      `${base}.json`,
      `${base}.mjs`,
      path.join(base, 'index.ts'),
    ];
    const resolved = candidates.find((candidate) => fs.existsSync(candidate));
    if (!resolved) return `import does not resolve inside core ("${specifier}")`;
    const relative = path.relative(coreSrc, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      return `import escapes packages/core ("${specifier}")`;
    }
    return null;
  }
  return `import "${specifier}" is outside core (only this package's own files and zod are allowed)`;
}

export function lintSource(filename, source) {
  const violations = [];
  SUPPRESSION.lastIndex = 0;
  let match;
  while ((match = SUPPRESSION.exec(source))) {
    violations.push({
      file: filename,
      line: lineOf(source, match.index),
      rule: 'no-suppression',
      message: `lint suppression "${match[0]}" is not allowed in packages/core`,
    });
  }

  const masked = maskNonCode(source);
  for (const rule of BANNED_GLOBALS) {
    rule.re.lastIndex = 0;
    while ((match = rule.re.exec(masked))) {
      violations.push({
        file: filename,
        line: lineOf(source, match.index),
        rule: rule.id,
        message: `banned ${rule.id}`,
      });
    }
  }

  for (const spec of importSpecifiers(source)) {
    const message = describeImport(spec.specifier, filename);
    if (message) {
      violations.push({
        file: filename,
        line: lineOf(source, spec.index),
        rule: 'import-boundary',
        message,
      });
    }
  }
  return violations;
}

export function sourceFiles(dir = coreSrc) {
  const found = [];
  if (!fs.existsSync(dir)) return found;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sourceFiles(full));
    else if (/\.(?:ts|tsx|js|mjs|cjs)$/.test(entry.name)) found.push(full);
  }
  return found;
}

export function lintTree(dir = coreSrc) {
  const violations = [];
  for (const file of sourceFiles(dir)) {
    violations.push(...lintSource(file, fs.readFileSync(file, 'utf8')));
  }
  return violations;
}

function isMain() {
  const invoked = process.argv[1] ? path.resolve(process.argv[1]) : '';
  return invoked === fileURLToPath(import.meta.url);
}

if (isMain()) {
  const violations = lintTree();
  if (violations.length === 0) {
    console.log(`core purity guard: ${sourceFiles().length} files ok`);
    process.exit(0);
  }
  for (const violation of violations) {
    const rel = path.relative(coreRoot, violation.file);
    console.error(`${rel}:${violation.line} ${violation.rule}: ${violation.message}`);
  }
  console.error(`core purity guard: ${violations.length} violation(s)`);
  process.exit(1);
}
