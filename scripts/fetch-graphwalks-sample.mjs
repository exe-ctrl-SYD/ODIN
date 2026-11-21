// @target: /scripts/fetch-graphwalks-sample.mjs [modified] | @lang: javascript | @theory: Empirical Benchmarking
// @intent: Fetches real openai/graphwalks rows from the Hugging Face Datasets Server and writes clean JSONL for Odin benchmarking.

import fs from 'node:fs';
import path from 'node:path';

const STRATIFIED_OFFSETS = [0, 150, 350, 800, 575, 650, 725, 900];

function parseArgs(argv) {
  const opts = {
    limit: 20,
    offset: 0,
    split: 'train',
    out: 'data/graphwalks-real.jsonl',
    stratified: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--limit' && argv[i + 1]) opts.limit = Math.max(1, Math.min(100, Number.parseInt(argv[++i], 10) || 20));
    else if (a === '--offset' && argv[i + 1]) opts.offset = Math.max(0, Number.parseInt(argv[++i], 10) || 0);
    else if (a === '--split' && argv[i + 1]) opts.split = argv[++i];
    else if (a === '--out' && argv[i + 1]) opts.out = argv[++i];
    else if (a === '--stratified') opts.stratified = true;
  }
  return opts;
}

async function fetchHfRows(split, offset, length) {
  const url =
    `https://datasets-server.huggingface.co/rows` +
    `?dataset=${encodeURIComponent('openai/graphwalks')}` +
    `&config=default&split=${encodeURIComponent(split)}` +
    `&offset=${offset}&length=${length}`;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (res.ok) {
      const data = await res.json();
      return Array.isArray(data.rows) ? data.rows : [];
    }
    if ((res.status === 502 || res.status === 503 || res.status === 429) && attempt === 0) {
      await new Promise((r) => setTimeout(r, 800));
      continue;
    }
    throw new Error(`Hugging Face Datasets Server returned HTTP ${res.status}: ${await res.text()}`);
  }
  return [];
}

function normalizeRow(entry, idFallback, offset) {
  const r = entry.row ?? entry;
  const answerNodes = Array.isArray(r.answer_nodes)
    ? r.answer_nodes.map(String)
    : Array.isArray(r.answerNodes)
      ? r.answerNodes.map(String)
      : [];
  const problemType = r.problem_type ?? 'unknown';
  return {
    id: r.id ?? idFallback,
    ...(offset !== undefined ? { offset } : {}),
    problem_type: problemType,
    prompt: String(r.prompt ?? ''),
    answer_nodes: answerNodes,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const records = [];

  if (opts.stratified) {
    console.log(
      `Fetching ${STRATIFIED_OFFSETS.length} stratified rows from openai/graphwalks (${opts.split}, offsets=${STRATIFIED_OFFSETS.join(',')})...`,
    );
    for (const offset of STRATIFIED_OFFSETS) {
      const rows = await fetchHfRows(opts.split, offset, 1);
      if (rows.length === 0) {
        throw new Error(`No row returned from Hugging Face Datasets Server at offset=${offset}.`);
      }
      const norm = normalizeRow(rows[0], `hf-real-off${offset}-${rows[0]?.row?.problem_type ?? 'unknown'}`, offset);
      // Force deterministic id format including offset and problem_type
      norm.id = `hf-real-off${offset}-${norm.problem_type}`;
      records.push(norm);
    }
  } else {
    console.log(`Fetching up to ${opts.limit} rows from openai/graphwalks (${opts.split}, offset=${opts.offset})...`);
    const rows = await fetchHfRows(opts.split, opts.offset, opts.limit);
    if (rows.length === 0) {
      throw new Error('No rows returned from Hugging Face Datasets Server.');
    }
    rows.forEach((entry, idx) => {
      records.push(normalizeRow(entry, `hf-gw-${opts.offset + idx + 1}`, undefined));
    });
  }

  const outPath = path.resolve(opts.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const lines = records.map((rec) => JSON.stringify(rec));
  fs.writeFileSync(outPath, `${lines.join('\n')}\n`, 'utf8');
  console.log(`Saved ${lines.length} real openai/graphwalks rows -> ${outPath}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
