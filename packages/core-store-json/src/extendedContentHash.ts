// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core-store-json/src/extendedContentHash.ts | @lang: typescript | @theory: G7 Extended Content Hash
// @intent: Compute a deterministic SHA-256 content hash spanning vault, situational cortex, lexicon, organStateStore (odin-organ-state.json), narrator sidecar (odin-narrator-readings.json), and ROM overlay files without mutating disk or canon state.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { compareCodeUnit } from '@workspace/core';
import { NARRATOR_READINGS_SIDECAR_FILENAME } from './narratorReadingSidecar.js';

export interface ExtendedWorkspaceContentHash {
  readonly hash: string;
  readonly components: Readonly<Record<string, string | null>>;
  readonly filesHashed: readonly string[];
}

export interface ExtendedContentHashOptions {
  readonly romDir?: string | null;
  readonly canonicalWorldHash?: string | null;
}

const MAX_HASH_FILE_BYTES = 16 * 1024 * 1024;

function sha256FileOrNull(filePath: string): string | null {
  try {
    const st = fs.lstatSync(filePath);
    if (st.isSymbolicLink() || !st.isFile()) return null;
    if (st.size > MAX_HASH_FILE_BYTES) return null;
    const buf = fs.readFileSync(filePath);
    return createHash('sha256').update(buf).digest('hex');
  } catch {
    return null;
  }
}

function collectRomOverlayFiles(romDir: string): string[] {
  const results: string[] = [];
  const walk = (dir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => compareCodeUnit(a.name, b.name));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        results.push(full);
      }
    }
  };
  walk(romDir);
  return results.sort(compareCodeUnit);
}

/**
 * Computes the G7 extended workspace content hash covering canon vault, situational cortex,
 * lexicon, organStateStore output (odin-organ-state.json), narrator sidecar, and ROM overlays.
 */
export function computeExtendedWorkspaceContentHash(
  workspaceDir: string,
  options: ExtendedContentHashOptions = {},
): ExtendedWorkspaceContentHash {
  const resolvedWs = path.resolve(workspaceDir);
  const components: Record<string, string | null> = {};
  const filesHashed: string[] = [];

  if (options.canonicalWorldHash !== undefined) {
    components.canonicalWorldHash = options.canonicalWorldHash;
  }

  const fixedFiles: Array<readonly [string, string]> = [
    ['vault', 'odin-personal-vault.json'],
    ['cardBodies', 'odin-card-bodies.blobs.jsonl'],
    ['cortex', 'odin-situational-cortex.json'],
    ['lexicon', 'odin-yggdrasil-lexicon.json'],
    ['organState', 'odin-organ-state.json'],
    ['narratorSidecar', NARRATOR_READINGS_SIDECAR_FILENAME],
  ];

  for (const [key, rel] of fixedFiles) {
    const full = path.join(resolvedWs, rel);
    const digest = sha256FileOrNull(full);
    components[key] = digest;
    if (digest) filesHashed.push(rel);
  }

  const romDir = options.romDir ? path.resolve(options.romDir) : path.join(resolvedWs, 'rom');
  const romFiles = collectRomOverlayFiles(romDir);
  const romHash = createHash('sha256');
  let romFileCount = 0;
  for (const full of romFiles) {
    const digest = sha256FileOrNull(full);
    if (!digest) continue;
    const rel = path.relative(romDir, full).replace(/\\/g, '/');
    romHash.update(`${rel}:${digest}\n`);
    filesHashed.push(`rom/${rel}`);
    romFileCount += 1;
  }
  components.romOverlays = romFileCount > 0 ? romHash.digest('hex') : null;

  const overall = createHash('sha256');
  const sortedKeys = Object.keys(components).sort(compareCodeUnit);
  for (const k of sortedKeys) {
    overall.update(`${k}=${components[k] ?? 'null'}\n`);
  }

  return {
    hash: overall.digest('hex'),
    components,
    filesHashed: filesHashed.sort(compareCodeUnit),
  };
}
