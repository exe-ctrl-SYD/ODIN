// Local research-papers verification runner (reads papers from git-ignored --papers-dir).
// Never commits papers or generated reports; writes audit output to <papers-dir>/report.md.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractTextFromPdfBuffer } from '../apps/observatory/pdfExtract.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flagVal = (name) => {
  const idx = args.indexOf(name);
  return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : null;
};
const papersDir = path.resolve(flagVal('--papers-dir') || path.join(root, 'data', 'research-papers'));
const withContrast = args.includes('--with-contrast');
const port = Number(process.env.PORT ?? 3198);
const dataDir = path.join(papersDir, 'vault-run');

const PAPERS = [
  { id: 'generative-agents-2304.03442', file: 'generative-agents-2304.03442.pdf', label: 'Generative Agents (Park et al., 2023)' },
  { id: 'memgpt-2310.08560', file: 'memgpt-2310.08560.pdf', label: 'MemGPT (Packer et al., 2023)' },
  { id: 'soar-2205.03854', file: 'soar-2205.03854.pdf', label: 'Soar Overview (Laird, 2022)' },
  { id: 'cls-mcclelland-1995', file: 'cls-mcclelland-1995.pdf', label: 'CLS (McClelland, McNaughton & O\'Reilly, 1995)' },
];

const QUESTIONS = [
  'How do Generative Agents organize their memory stream, retrieval scoring, and periodic reflection?',
  'How does MemGPT manage limited context windows using virtual context paging between main context and archival or recall storage?',
  'How does Soar handle impasses, subgoaling, working memory, and chunking to turn deliberation into reusable skills?',
  'According to Complementary Learning Systems (CLS), why are fast hippocampal learning and slow interleaved neocortical consolidation both needed to prevent catastrophic interference?',
  'How do these four papers connect to ODIN\'s sleep cycle, non-destructive cold storage, and context-horizon design?',
  'What does reflection mean across the ingested sources, and are different meanings kept separate?',
  'How can failures or impasses during planning transfer into reusable procedures across skills?',
  'Which claims in the vault still have unresolved [TBD] gaps or sleep-cycle merge candidates?',
];

function loadPaperText(paper) {
  const pdfPath = path.join(papersDir, paper.file);
  const txtPath = pdfPath.replace(/\.pdf$/i, '.txt');
  if (fs.existsSync(txtPath)) {
    return {
      text: fs.readFileSync(txtPath, 'utf8'),
      format: 'txt',
      pages: 1,
      warnings: [],
    };
  }
  if (!fs.existsSync(pdfPath)) {
    throw new Error(`Missing paper file: ${pdfPath} (or ${txtPath})`);
  }
  const buf = fs.readFileSync(pdfPath);
  const res = extractTextFromPdfBuffer(buf);
  if (!res.ok) {
    throw new Error(`PDF extraction failed for ${paper.file}: ${(res.errors || []).join('; ')}`);
  }
  return {
    text: res.text,
    format: 'pdf',
    pages: res.pageCount,
    warnings: res.warnings || [],
  };
}

fs.rmSync(dataDir, { recursive: true, force: true });
fs.mkdirSync(dataDir, { recursive: true });

const child = spawn(process.execPath, [
  '--max-old-space-size=768',
  '--max-semi-space-size=16',
  path.join(root, 'apps', 'observatory', 'server.mjs'),
], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(port),
    ODIN_DATA_DIR: dataDir,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let stderr = '';
child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

function waitForServer() {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (child.exitCode !== null) {
        reject(new Error(`Server exited early (${child.exitCode}).\n${stderr}`));
        return;
      }
      fetch(`http://127.0.0.1:${port}/api/state`).then((r) => {
        if (r.ok) resolve();
        else if (Date.now() - started > 30000) reject(new Error('Server /api/state timeout'));
        else setTimeout(tick, 200);
      }).catch(() => {
        if (Date.now() - started > 30000) reject(new Error(`Server unreachable.\n${stderr}`));
        else setTimeout(tick, 200);
      });
    };
    tick();
  });
}

function summarizeProbe(cards, aliases, term) {
  const rx = new RegExp(`\\b${term}\\b`, 'i');
  const hits = cards.filter((c) => rx.test(String(c.title ?? '')));
  return {
    term,
    totalCards: hits.length,
    exactCards: hits.filter((c) => String(c.title ?? '').trim().toLowerCase() === term.toLowerCase()),
    sample: hits.slice(0, 12).map((c) => ({
      nuid: c.nuid,
      mark: String(c.nuid ?? '').split('-')[3] || '?',
      title: c.title,
      sig: c.sig,
      sourceDocs: c.fields?.source_docs ?? c.fields?.source_doc ?? '',
      mergeCandidates: c.fields?.merge_candidates ?? '',
      aliasCount: aliases.filter((a) => a.targetNuid === c.nuid).length,
      contentPreview: String(c.content ?? '').slice(0, 220).replace(/\s+/g, ' '),
    })),
  };
}

try {
  await waitForServer();
  const ingestRows = [];
  let peakHeapMb = 0;

  const docsToIngest = PAPERS.map((p) => ({ ...p, ...loadPaperText(p) }));
  if (withContrast) {
    docsToIngest.push({
      id: 'optics-contrast-control',
      file: '(synthetic-optics-control)',
      label: 'Optics Control Passage (non-copyrighted)',
      text: [
        'Reflection in geometric optics describes how light rays bounce off a polished mirror or curved glass lens.',
        'When a beam of light strikes a flat mirror, the angle of reflection equals the angle of incidence.',
        'Speculum mirrors and optical lenses rely on reflection and refraction of light photons.',
      ].join(' '),
      format: 'txt',
      pages: 1,
      warnings: [],
    });
  }

  for (const doc of docsToIngest) {
    const t0 = Date.now();
    const resp = await fetch(`http://127.0.0.1:${port}/api/ingest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rawText: doc.text,
        sourceDoc: doc.id,
        observer: 'creator:odin',
        role: 'creator',
      }),
    });
    const raw = await resp.text();
    const elapsedMs = Date.now() - t0;
    if (!resp.ok) {
      throw new Error(`Ingest failed for ${doc.id}: HTTP ${resp.status} ${raw.slice(0, 500)}`);
    }
    const payload = JSON.parse(raw);
    const ir = payload.ingestResult || {};
    const heapMb = Number(payload.systemHealth?.heapUsedMB ?? 0);
    if (heapMb > peakHeapMb) peakHeapMb = heapMb;
    const spanPct = ir.factsTotal ? Math.round((ir.factsWithSpan / ir.factsTotal) * 1000) / 10 : 100;
    ingestRows.push({
      id: doc.id,
      label: doc.label,
      pages: doc.pages,
      chars: doc.text.length,
      elapsedMs,
      created: ir.createdNuids?.length ?? 0,
      updated: ir.updatedNuids?.length ?? 0,
      links: ir.linkedSvoCount ?? 0,
      sentences: ir.sentenceCount ?? 0,
      spanPct,
      coverage: ir.ingestion?.coverage ?? 1,
      heapMb,
    });
    console.log(`[ingest] ${doc.id}: +${ir.createdNuids?.length ?? 0} created, ~${ir.updatedNuids?.length ?? 0} updated, ${ir.linkedSvoCount ?? 0} links, ${elapsedMs}ms, heap=${heapMb}MB`);
  }

  const exported = await fetch(`http://127.0.0.1:${port}/api/core/export`).then((r) => r.json());
  const vaultFile = path.join(dataDir, 'odin-personal-vault.json');
  const persisted = fs.existsSync(vaultFile) ? JSON.parse(fs.readFileSync(vaultFile, 'utf8')) : {};
  const cards = exported.cards || [];
  const links = exported.links || [];
  const aliases = persisted.nuidAliases || [];

  const probeTerms = ['memory', 'reflection', 'consolidation', 'chunking', 'impasse', 'hippocampus', 'neocortex', 'archival'];
  const probes = probeTerms.map((term) => summarizeProbe(cards, aliases, term));

  const qaRows = [];
  for (const question of QUESTIONS) {
    const resp = await fetch(`http://127.0.0.1:${port}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        message: question,
        backendMode: 'odin-direct',
        observer: 'creator:odin',
        role: 'creator',
      }),
    });
    const chat = await resp.json();
    qaRows.push({
      question,
      latencyMs: chat.latencyMs,
      hits: (chat.semanticHits || []).slice(0, 6).map((h) => `${h.title} (${h.scoreMilli}/1000)`),
      reply: chat.reply || '',
    });
    console.log(`[qa] "${question.slice(0, 54)}..." -> ${(chat.semanticHits || []).length} hits (${chat.latencyMs}ms)`);
  }

  const md = [
    '# ODIN Research Papers Cross-Document Audit Report',
    '',
    `Generated: ${new Date().toISOString()}`,
    `Papers dir: \`${papersDir}\``,
    `Total active cards: **${cards.length}** | Total links: **${links.length}** | Peak server heap: **${peakHeapMb} MB**`,
    '',
    '## 1. Per-Document Ingestion Metrics',
    '',
    '| Document | Pages | Extracted Chars | Created | Updated | Links | Sentences | Fact Spans | Coverage | Time (ms) | Heap (MB) |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...ingestRows.map((r) => `| ${r.label} | ${r.pages} | ${r.chars} | ${r.created} | ${r.updated} | ${r.links} | ${r.sentences} | ${r.spanPct}% | ${Math.round(r.coverage * 1000) / 10}% | ${r.elapsedMs} | ${r.heapMb} |`),
    '',
    '## 2. Cross-Document Identity Probe',
    '',
    ...probes.flatMap((p) => [
      `### Term: \`${p.term}\` (${p.totalCards} matching cards, ${p.exactCards.length} exact-title cards)`,
      '',
      ...p.sample.map((s) => `- **${s.title}** (\`${s.nuid}\`, mark=\`${s.mark}\`, sig=${s.sig}, sources=\`${s.sourceDocs}\`, aliases=${s.aliasCount}${s.mergeCandidates ? `, merge_candidates=\`${s.mergeCandidates}\`` : ''})\n  ${s.contentPreview}`),
      '',
    ]),
    '## 3. Goal-Alignment Q&A (Odin Direct)',
    '',
    ...qaRows.flatMap((q, i) => [
      `### Q${i + 1}: ${q.question}`,
      `- Latency: ${q.latencyMs} ms`,
      `- Top Semantic Hits: ${q.hits.join(', ') || 'none'}`,
      '',
      '```text',
      q.reply,
      '```',
      '',
    ]),
  ].join('\n');

  const reportPath = path.join(papersDir, 'report.md');
  fs.writeFileSync(reportPath, md, 'utf8');
  console.log(`\nReport written to ${reportPath}`);
} finally {
  await new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('exit', resolve);
    child.kill('SIGTERM');
    setTimeout(resolve, 2000).unref?.();
  });
}
