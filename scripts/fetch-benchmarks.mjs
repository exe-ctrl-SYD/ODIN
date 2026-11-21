// @target: /scripts/fetch-benchmarks.mjs [new file] | @lang: javascript | @theory: Empirical Benchmarking
// @intent: Fetches real public benchmark rows (ZebraLogic, BABILong, CLadder) from Hugging Face Datasets Server and normalizes them into JSONL for odin-gauntlet.mjs.

import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const opts = {
    suite: 'all',
    limit: 8,
    babiConfig: '4k',
    outDir: 'data',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--suite' && argv[i + 1]) opts.suite = argv[++i].toLowerCase();
    else if (a === '--limit' && argv[i + 1]) opts.limit = Math.max(1, Math.min(50, Number.parseInt(argv[++i], 10) || 8));
    else if (a === '--babi-config' && argv[i + 1]) opts.babiConfig = argv[++i];
    else if (a === '--out-dir' && argv[i + 1]) opts.outDir = argv[++i];
  }
  return opts;
}

async function fetchJsonWithRetry(url) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (res.ok) return res.json();
    if ((res.status === 502 || res.status === 503 || res.status === 429) && attempt === 0) {
      await new Promise((r) => setTimeout(r, 800));
      continue;
    }
    throw new Error(`HTTP ${res.status} (${url}): ${(await res.text()).slice(0, 180)}`);
  }
  return null;
}

function normSym(s) {
  return String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizeZebraRow(entry, idx) {
  const r = entry.row ?? entry;
  const sol = r.solution ?? {};
  const header = Array.isArray(sol.header) ? sol.header : [];
  const rows = Array.isArray(sol.rows) ? sol.rows : [];
  const houses = rows.length || Number(String(r.size ?? '4').split('*')[0]) || 4;
  const categories = Object.create(null);
  const groundTruth = Object.create(null);

  for (let c = 1; c < header.length; c += 1) {
    const catName = normSym(header[c] || `cat_${c}`);
    categories[catName] = [];
  }
  for (let hi = 0; hi < rows.length; hi += 1) {
    const row = rows[hi];
    const houseNum = String(Number.parseInt(String(row[0]), 10) || hi + 1);
    for (let c = 1; c < header.length; c += 1) {
      const catName = normSym(header[c] || `cat_${c}`);
      let val = normSym(row[c]);
      if (val) {
        if (Object.prototype.hasOwnProperty.call(groundTruth, val)) {
          val = `${catName}_${val}`;
        }
        categories[catName].push(val);
        groundTruth[val] = houseNum;
      }
    }
  }

  const puzzleText = String(r.puzzle ?? '');
  const cluesMatch = /##\s*Clues:?\s*([\s\S]*)$/i.exec(puzzleText);
  const cluesSrc = cluesMatch ? cluesMatch[1] : puzzleText;
  const clues = cluesSrc
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*\d+\.\s*/, '').trim())
    .filter((l) => l.length > 6 && !l.startsWith('#'));

  return {
    id: r.id ?? `hf-zebra-${idx + 1}`,
    title: `HF ZebraLogic (${r.size ?? `${houses}x${header.length - 1}`})`,
    houses,
    categories,
    clues,
    groundTruth,
  };
}

async function fetchZebraLogic(limit, outDir) {
  const candidates = [
    { dataset: 'WildEval/ZebraLogic', config: 'grid_mode', split: 'test' },
    { dataset: 'allenai/ZebraLogicBench', config: 'grid_mode', split: 'test' },
  ];
  let rows = null;
  let lastErr = '';
  for (const c of candidates) {
    const url =
      `https://datasets-server.huggingface.co/rows` +
      `?dataset=${encodeURIComponent(c.dataset)}&config=${encodeURIComponent(c.config)}` +
      `&split=${encodeURIComponent(c.split)}&offset=0&length=${limit}`;
    try {
      const data = await fetchJsonWithRetry(url);
      if (Array.isArray(data?.rows) && data.rows.length > 0) {
        rows = data.rows;
        break;
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }
  if (!rows) {
    console.warn(`[fetch:zebralogic] Skipped (${lastErr || 'no rows'})`);
    return null;
  }
  const normalized = rows.map(normalizeZebraRow).filter((r) => r.clues.length > 0 && Object.keys(r.groundTruth).length > 0);
  const outPath = path.resolve(outDir, 'zebralogic-real.jsonl');
  fs.writeFileSync(outPath, `${normalized.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8');
  console.log(`Saved ${normalized.length} ZebraLogic rows -> ${outPath}`);
  return outPath;
}

async function fetchBabiLong(limit, babiConfig, outDir) {
  const taskSplits = ['qa1', 'qa2', 'qa3', 'qa4', 'qa5'];
  const perSplit = Math.max(1, Math.ceil(limit / taskSplits.length));
  const out = [];
  for (const sp of taskSplits) {
    const url =
      `https://datasets-server.huggingface.co/rows` +
      `?dataset=${encodeURIComponent('RMT-team/babilong')}&config=${encodeURIComponent(babiConfig)}` +
      `&split=${encodeURIComponent(sp)}&offset=0&length=${perSplit}`;
    try {
      const data = await fetchJsonWithRetry(url);
      for (const entry of data?.rows ?? []) {
        const r = entry.row ?? entry;
        out.push({
          id: `hf-babilong-${babiConfig}-${sp}-${out.length + 1}`,
          taskType: sp,
          targetScaleLabel: babiConfig,
          context: String(r.input ?? r.context ?? ''),
          question: String(r.question ?? ''),
          answer: String(r.target ?? r.answer ?? ''),
        });
      }
    } catch (err) {
      console.warn(`[fetch:babilong:${sp}] ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (out.length === 0) return null;
  const trimmed = out.slice(0, limit);
  const outPath = path.resolve(outDir, 'babilong-real.jsonl');
  fs.writeFileSync(outPath, `${trimmed.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8');
  console.log(`Saved ${trimmed.length} BABILong rows (${babiConfig}) -> ${outPath}`);
  return outPath;
}

async function fetchCladder(limit, outDir) {
  const candidates = [
    { dataset: 'causal-nlp/CLadder', config: 'default', split: 'full_v1.5_default' },
    { dataset: 'pharaouk/CLadder', config: 'default', split: 'train' },
    { dataset: 'Crystalcareai/Cladder-1.5', config: 'default', split: 'train' },
    { dataset: 'tasksource/cladder', config: 'default', split: 'test' },
    { dataset: 'tasksource/cladder', config: 'default', split: 'train' },
  ];
  let rows = null;
  let lastErr = '';
  for (const c of candidates) {
    const url =
      `https://datasets-server.huggingface.co/rows` +
      `?dataset=${encodeURIComponent(c.dataset)}&config=${encodeURIComponent(c.config)}` +
      `&split=${encodeURIComponent(c.split)}&offset=0&length=${limit}`;
    try {
      const data = await fetchJsonWithRetry(url);
      if (Array.isArray(data?.rows) && data.rows.length > 0) {
        rows = data.rows;
        break;
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }
  if (!rows) {
    console.warn(`[fetch:cladder] Skipped (${lastErr || 'no rows'})`);
    return null;
  }
  const normalized = rows.map((entry, idx) => {
    const r = entry.row ?? entry;
    const rawAns = String(r.label ?? r.answer ?? '').trim().toLowerCase();
    const expectedAnswer = rawAns === 'yes' || rawAns === '1' || rawAns === 'true' ? 'yes' : 'no';
    const rawRung = String(r.rung ?? r.meta?.rung ?? 'intervention').toLowerCase();
    const rung = rawRung.includes('3') || rawRung.includes('counter')
      ? 'counterfactual'
      : rawRung.includes('1') || rawRung.includes('assoc')
        ? 'association'
        : 'intervention';
    const qText = [r.background, r.given_info, r.prompt ?? r.question].filter(Boolean).join(' ');
    return {
      id: r.question_id ?? r.id ?? `hf-cladder-${idx + 1}`,
      title: `HF CLadder (${rung})`,
      rung,
      question: qText,
      expectedAnswer,
      referenceLoreScript: '',
    };
  });
  const outPath = path.resolve(outDir, 'cladder-real.jsonl');
  fs.writeFileSync(outPath, `${normalized.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8');
  console.log(`Saved ${normalized.length} CLadder rows -> ${outPath}`);
  return outPath;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  fs.mkdirSync(path.resolve(opts.outDir), { recursive: true });
  const runAll = opts.suite === 'all';
  if (runAll || opts.suite === 'zebralogic') await fetchZebraLogic(opts.limit, opts.outDir);
  if (runAll || opts.suite === 'babilong') await fetchBabiLong(opts.limit, opts.babiConfig, opts.outDir);
  if (runAll || opts.suite === 'cladder') await fetchCladder(opts.limit, opts.outDir);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
