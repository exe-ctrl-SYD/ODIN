#!/usr/bin/env node
/**
 * Practice-World Dump Harness (Step 0, textacy-fix-brief.md).
 * Ingests a prose.md file into a clean isolated Odin session and emits a
 * machine-readable JSON dump for R&D external scoring against SEAL/key.md.
 *
 * Hard invariant: NEVER opens key.md (enforced on CLI arguments).
 *
 * Usage:
 *   node --max-old-space-size=96 --max-semi-space-size=2 scripts/practice-world-dump.mjs \
 *     --prose <path/to/prose.md> [--seal <path/to/SEAL.md>] [--out <path/to/dump.json>]
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  analyzeProseWithTextacy,
  segmentProseSentencesWithSpans,
  tagSentencePOS,
} from '../packages/linguistics/dist/index.js';

function parseArgs(argv) {
  const out = { splitHalf: false };
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    if (k === '--prose' && i + 1 < argv.length) out.prose = argv[++i];
    else if (k === '--seal' && i + 1 < argv.length) out.seal = argv[++i];
    else if (k === '--out' && i + 1 < argv.length) out.out = argv[++i];
    else if (k === '--split-half') out.splitHalf = true;
    else if (k === '--help' || k === '-h') out.help = true;
  }
  return out;
}

function assertNotKeyFile(filePath, label) {
  if (!filePath) return;
  const base = path.basename(String(filePath)).toLowerCase();
  if (base === 'key.md' || base.endsWith('/key.md') || base.endsWith('\\key.md')) {
    throw new Error(`Refusing to open sealed answer key (${label}: ${filePath}).`);
  }
}

export async function generatePracticeWorldDump({ prosePath, sealPath = null, splitHalf = false } = {}) {
  if (!prosePath) throw new Error('Missing required --prose <path> argument.');
  assertNotKeyFile(prosePath, '--prose');
  assertNotKeyFile(sealPath, '--seal');

  const absProse = path.resolve(prosePath);
  const rawBytes = fs.readFileSync(absProse);
  const proseText = rawBytes.toString('utf8');
  const proseSha256 = crypto.createHash('sha256').update(rawBytes).digest('hex');

  let sealVerified = null;
  if (sealPath) {
    const sealContent = fs.readFileSync(path.resolve(sealPath), 'utf8');
    sealVerified = sealContent.toLowerCase().includes(proseSha256.toLowerCase());
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-pw-dump-'));
  process.env.ODIN_NO_LISTEN = '1';
  process.env.ODIN_DATA_DIR = tmpDir;

  try {
    const {
      resetIngestSession,
      runIngestion,
      askOfflineGrounded,
      getExtrapolationLedgerSnapshot,
      server,
    } = await import('../apps/observatory/server.mjs');
    resetIngestSession();

    const analysis = analyzeProseWithTextacy(proseText, { sourceDoc: path.basename(absProse) });
    const spanSentences = segmentProseSentencesWithSpans(proseText);
    const sentences = spanSentences.map((s, idx) => ({
      index: idx,
      spanStart: s.start,
      spanEnd: s.end,
      text: s.text,
      tokens: tagSentencePOS(s.text).map((t) => ({
        text: t.text,
        lower: t.lower,
        pos: t.pos,
        isCapitalized: Boolean(t.isCapitalized),
      })),
    }));

    let ingestSummary;
    let half1Ledger = null;
    let half2Ledger = null;
    if (splitHalf && spanSentences.length >= 2) {
      const midIdx = Math.max(1, Math.floor(spanSentences.length / 2));
      const splitOffset = spanSentences[midIdx - 1].end;
      const half1Text = proseText.slice(0, splitOffset).trim();
      const half2Text = proseText.slice(splitOffset).trim();
      const s1 = await runIngestion(half1Text, {
        actor: 'creator:odin',
        sourceDoc: `${path.basename(absProse)}#half1`,
        independentSourceId: `${path.basename(absProse)}#half1`,
      });
      half1Ledger = getExtrapolationLedgerSnapshot();
      const s2 = half2Text
        ? await runIngestion(half2Text, {
          actor: 'creator:odin',
          sourceDoc: `${path.basename(absProse)}#half2`,
          independentSourceId: `${path.basename(absProse)}#half2`,
        })
        : null;
      half2Ledger = getExtrapolationLedgerSnapshot();
      ingestSummary = s2 ?? s1;
    } else {
      ingestSummary = await runIngestion(proseText, {
        actor: 'creator:odin',
        sourceDoc: path.basename(absProse),
      });
    }

    const extrapolationLedger = getExtrapolationLedgerSnapshot();

    // Probe Observatory HTTP /api/core/export or direct state via offline query + vault files
    const vaultCheck = askOfflineGrounded('summary', { observer: 'creator:odin', role: 'creator' });
    const dumpPayload = {
      schemaVersion: 'practice-world-dump.v1',
      proseFile: path.basename(absProse),
      proseSha256,
      sealVerified,
      sentenceCount: sentences.length,
      sentences,
      textacy: {
        entities: analysis.entities,
        nounChunks: analysis.nounChunks,
        svoTriples: analysis.svoTriples,
        clauseRelations: analysis.clauseRelations,
        prepositionalPhrases: analysis.prepositionalPhrases,
        taxonomicAssertions: analysis.taxonomicAssertions,
      },
      ingestSummary,
      extrapolationLedger,
      ...(splitHalf ? { half1Ledger, half2Ledger } : {}),
      probeSemanticHitCount: vaultCheck.semanticHits?.length ?? 0,
    };
    void server;
    return dumpPayload;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const isCli = import.meta.url === new URL(`file:///${process.argv[1].replace(/\\/g, '/')}`).href;
if (isCli) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.prose) {
    console.log('Usage: node --max-old-space-size=96 --max-semi-space-size=2 scripts/practice-world-dump.mjs --prose <prose.md> [--seal <SEAL.md>] [--split-half] [--out <dump.json>]');
    process.exit(args.help ? 0 : 1);
  }
  const dump = await generatePracticeWorldDump({ prosePath: args.prose, sealPath: args.seal ?? null, splitHalf: args.splitHalf });
  const json = JSON.stringify(dump, null, 2);
  if (args.out) {
    fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
    fs.writeFileSync(path.resolve(args.out), json, 'utf8');
    console.log(`Practice-world dump written: ${args.out} (sha256=${dump.proseSha256}, sentences=${dump.sentenceCount})`);
  } else {
    console.log(json);
  }
}
