#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/reasoning-hygiene-grep.mjs | @lang: javascript | @theory: Pre-Sealed Hygiene Tripwire
// @intent: Scan non-test source files under packages/ and apps/ and fail immediately if any practice-story or sealed-boundary reference string appears.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCAN_ROOTS = ['packages', 'apps'];
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'coverage']);
const SOURCE_EXTS = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json']);

const FORBIDDEN_PATTERNS = [
  { id: 'cains_jawbone', re: /cain['’]?s\s+jawbone/i },
  { id: 'three_pigs', re: /three[-_\s]+pigs/i },
  { id: 'big_bad_wolf', re: /big\s+bad\s+wolf/i },
  { id: 'straw_house', re: /straw\s+house/i },
  { id: 'stick_house', re: /stick\s+house/i },
  { id: 'brick_house', re: /brick\s+house/i },
  { id: 'held_back_md', re: /held-back\.md/i },
  { id: 'odin_sealed', re: /odin-sealed/i },
  { id: 'three_pigs_key', re: /three-pigs\/key\.md/i },
  { id: 'practice_world_key', re: /practice-world\/key\.md/i },
  { id: 'legacy_blackboard_md', re: /\bblackboard\.md\b/i },
  { id: 'practice_reed', re: /\bReed\b/i },
  { id: 'practice_fern', re: /\bFern\b/i },
  { id: 'practice_grandmother', re: /\bgrandmother\b/i },
  { id: 'practice_sheriff', re: /\bSheriff\b/i },
  { id: 'practice_cole', re: /\bCole\b/i },
  { id: 'practice_currant', re: /\bcurrant\b/i },
  { id: 'practice_bram', re: /\bBram\b/i },
  { id: 'practice_mason', re: /\bMason\b/i },
];

// Verified pre-existing boundary-exclusion guards / comments and generic catalog entries
// (never practice-story leaks). Any new hit anywhere else fails immediately.
const BOUNDARY_EXCLUSION_ALLOWLIST = new Set([
  'packages/core-store-json/src/astEarIndexer.ts:75:odin_sealed',
  'packages/core-store-json/src/astEarIndexer.ts:82:legacy_blackboard_md',
  'packages/core-store-json/src/luckMeterHook.ts:2:odin_sealed',
  'packages/core-store-json/src/luckMeterHook.ts:90:odin_sealed',
  'packages/core-store-json/src/luckMeterHook.ts:167:odin_sealed',
  'packages/core-store-json/src/odinDoctor.ts:66:odin_sealed',
  'packages/core/src/cards/lore-templates/templates.json:40258:practice_grandmother',
  'packages/core/src/tags/masterTagLibrary.ts:48:practice_reed',
  'packages/linguistics/src/trivetEngine.ts:27:practice_bram',
  'packages/linguistics/src/zebraCluePicker.ts:70:practice_mason',
]);

function isTestFile(relPath) {
  const base = path.basename(relPath);
  return (
    base.includes('.test.') ||
    base.includes('.spec.') ||
    relPath.includes('/__tests__/') ||
    relPath.includes('/tests/')
  );
}

function collectFiles(absDir, out) {
  let entries;
  try {
    entries = fs.readdirSync(absDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(absDir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      collectFiles(full, out);
      continue;
    }
    if (!entry.isFile()) continue;
    if (!SOURCE_EXTS.has(path.extname(entry.name))) continue;
    const rel = path.relative(REPO_ROOT, full).replace(/\\/g, '/');
    if (isTestFile(rel)) continue;
    out.push({ full, rel });
  }
}

const files = [];
for (const root of SCAN_ROOTS) {
  collectFiles(path.join(REPO_ROOT, root), files);
}
files.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));

const hits = [];
let allowlistedCount = 0;
for (const { full, rel } of files) {
  const text = fs.readFileSync(full, 'utf8');
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const line = lines[i];
    for (const pat of FORBIDDEN_PATTERNS) {
      const match = pat.re.exec(line);
      if (!match) continue;
      const key = `${rel}:${lineNum}:${pat.id}`;
      if (BOUNDARY_EXCLUSION_ALLOWLIST.has(key)) {
        allowlistedCount += 1;
        continue;
      }
      hits.push({ rel, lineNum, pattern: pat.id, match: match[0] });
    }
  }
}

if (hits.length > 0) {
  console.error(`reasoning-hygiene-grep: FAILED (${hits.length} hit(s))`);
  for (const h of hits) {
    console.error(`  ${h.rel}:${h.lineNum} [${h.pattern}] ${h.match}`);
  }
  process.exit(1);
}

console.log(
  `reasoning-hygiene-grep: OK (${files.length} non-test source files scanned, 0 leaks, ${allowlistedCount} allowlisted boundary-exclusion guard(s))`,
);
