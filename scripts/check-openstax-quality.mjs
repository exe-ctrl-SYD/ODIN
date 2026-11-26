// Quality numbers for a local OpenStax Psychology 2e vault beside the 24 Nov 2026 baseline.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixtureDir = process.env.ODIN_OPENSTAX_DIR
  ? path.resolve(process.env.ODIN_OPENSTAX_DIR)
  : path.join(root, 'fixtures', 'openstax-psychology-2e');
const metricsPath = path.join(root, 'scripts', 'openstax-baseline-metrics.json');
const baselineMetrics = JSON.parse(fs.readFileSync(metricsPath, 'utf8'));
const BASELINE = baselineMetrics.baseline_2026_11_24;

const SPOT = [
  { id: 'Freud', full: 'Sigmund Freud', pattern: /^(?:sigmund\s+)?freud$/i, want: 'PER', avoid: ['CAL', 'ITM', 'CUI'] },
  { id: 'Pavlov', full: 'Ivan Pavlov', pattern: /^(?:ivan\s+)?pavlov$/i, want: 'PER', avoid: ['CUI'] },
  { id: 'Classical conditioning', pattern: /^classical conditioning$/i, want: 'CPT', avoid: ['LOC', 'CAL'] },
  { id: 'Neuron', pattern: /^neurons?$/i, want: 'CPT', avoid: ['FLO', 'FAU'] },
  { id: 'Hippocampus', pattern: /^hippocampus$/i, want: 'CPT', avoid: ['PRJ'] },
  { id: 'Piaget', full: 'Jean Piaget', pattern: /^(?:jean\s+)?piaget$/i, want: 'PER', avoid: ['SKL'] },
  { id: 'Schizophrenia', pattern: /^schizophrenia$/i, want: 'CPT', avoid: ['CAL'] },
  { id: 'Operant conditioning', pattern: /^operant conditioning$/i, want: 'CPT', avoid: ['ORG'] },
  { id: 'Memory', pattern: /^memory$/i, want: 'CPT', avoid: ['CAL'] },
  { id: 'Skinner', pattern: /^skinner$/i, want: 'PER', avoid: ['INT', 'ITM'] },
];

function loadVault(file) {
  const raw = fs.readFileSync(file);
  const json = file.endsWith('.gz') ? zlib.gunzipSync(raw).toString('utf8') : raw.toString('utf8');
  return JSON.parse(json);
}

function loadReport() {
  const reportPath = path.join(fixtureDir, 'ingest-report.json');
  if (!fs.existsSync(reportPath)) return null;
  return JSON.parse(fs.readFileSync(reportPath, 'utf8'));
}

const arg = process.argv[2];
const textPath = path.join(fixtureDir, 'psychology-2e.txt');
const vaultFile = arg
  ? path.resolve(arg)
  : fs.existsSync(path.join(fixtureDir, 'vault.json.gz'))
    ? path.join(fixtureDir, 'vault.json.gz')
    : null;
if (!vaultFile || !fs.existsSync(vaultFile) || !fs.existsSync(textPath)) {
  console.error([
    'Missing local OpenStax Psychology 2e fixture or built vault (not bundled in git under CC BY-NC-SA 4.0).',
    `Expected text:  ${textPath}`,
    `Expected vault: ${vaultFile ?? path.join(fixtureDir, 'vault.json.gz')}`,
    'To fetch & run locally:',
    '  1. Download Psychology 2e from https://openstax.org/details/books/psychology-2e',
    '     ("Access for free at openstax.org." — CC BY-NC-SA 4.0).',
    '  2. Place plain text at fixtures/openstax-psychology-2e/psychology-2e.txt (gitignored,',
    '     or set ODIN_OPENSTAX_DIR), then run: node scripts/build-openstax-vault.mjs',
    'Checked-in baseline numbers remain available at scripts/openstax-baseline-metrics.json.',
  ].join('\n'));
  process.exit(1);
}

const vault = loadVault(vaultFile);
const report = loadReport();
const cards = (vault.cards ?? []).filter((card) => !card.deleted && card.sig !== 'RUNE' && card.nuid !== 'ODIN-RUNE-ROOT-FE-SYD');
const links = vault.links ?? [];
const text = fs.readFileSync(textPath, 'utf8');

function fold(name) {
  return String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’]s$/i, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function isJunk(card) {
  const title = String(card.title ?? '').trim();
  const lower = title.toLowerCase();
  if (/^(?:figure|table|key terms|review questions|psychology 2e|chapter outline|index|openstax|learning objectives|summary)$/i.test(title)) return 'header';
  if (/^(?:figure|table|box)\b/i.test(title)) return 'header';
  if (title !== title.toLowerCase() && title === title.toUpperCase() && title.length < 40 && /objectives|outline|summary/.test(lower)) return 'header';
  if (/^[a-z][a-z\s-]{1,40}$/.test(title) && title.split(/\s+/).length <= 3) return 'lowercase';
  if (/\b(?:used|refers|thought|says|said)\b/i.test(title)) return 'fragment';
  if (/(?:['’]s)$/.test(title)) return 'possessive';
  const citation = new RegExp(`\\([^)]*\\b${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b[^)]*\\b(?:19|20)\\d{2}\\b[^)]*\\)`, 'i');
  if (title.split(/\s+/).length === 1 && /^[\p{Lu}]/u.test(title) && citation.test(text)) {
    const outside = text.replace(/\([^)]*\b(?:19|20)\d{2}\b[^)]*\)/g, ' ');
    const word = new RegExp(`(?<![\\p{L}\\p{M}])${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{M}])`, 'u');
    if (!word.test(outside)) return 'citation';
  }
  return null;
}

const junkCounts = {};
let junk = 0;
for (const card of cards) {
  const kind = isJunk(card);
  if (!kind) continue;
  junk += 1;
  junkCounts[kind] = (junkCounts[kind] ?? 0) + 1;
}

const learnObjectives = links.filter((link) => /learn/.test(String(link.relationshipType ?? '')) && /objective/i.test(String(link.targetNuid ?? '') + String(link.relationshipType ?? '')));
const objectiveLinks = links.filter((link) => {
  const rel = String(link.relationshipType ?? '');
  return rel === 'learn' || rel.startsWith('learn');
}).length;

function titlesMatching(pattern) {
  return cards.filter((card) => pattern.test(String(card.title ?? '')));
}

function pickSpotCard(item, hits) {
  const exact = hits.filter((card) => fold(card.title) === fold(item.id) || fold(card.title) === fold(item.full ?? ''));
  const pool = exact.length > 0 ? exact : hits.filter((card) => fold(card.title) === fold(item.id));
  const ranked = (pool.length > 0 ? pool : hits).slice().sort((a, b) => {
    const aScore = (a.sig === item.want ? 4 : 0) + (item.avoid.includes(a.sig) ? -2 : 0) + (fold(a.title) === fold(item.id) ? 2 : 0);
    const bScore = (b.sig === item.want ? 4 : 0) + (item.avoid.includes(b.sig) ? -2 : 0) + (fold(b.title) === fold(item.id) ? 2 : 0);
    return bScore - aScore;
  });
  return ranked[0];
}

const peopleGroups = [
  { id: 'Freud', full: /sigmund freud/i, bare: /^freud$/i },
  { id: 'Pavlov', full: /ivan pavlov/i, bare: /^pavlov$/i },
  { id: 'Piaget', full: /jean piaget/i, bare: /^piaget$/i },
  { id: 'Skinner', full: /skinner/i, bare: /^skinner$/i },
];
let duplicatePeople = 0;
const duplicateDetail = [];
for (const group of peopleGroups) {
  const hits = titlesMatching(group.full).concat(titlesMatching(group.bare));
  const unique = new Map();
  for (const card of hits) unique.set(card.nuid, card.title);
  if (unique.size > 1) {
    duplicatePeople += 1;
    duplicateDetail.push(`${group.id}: ${[...unique.values()].join(' / ')}`);
  }
}

const sentences = report?.ingestResult?.sentenceCount ?? BASELINE.sentences;
const linkCount = links.length;
const linksPer100 = sentences ? Math.round((linkCount / sentences) * 10000) / 100 : null;
const cardsWithSpan = cards.filter((card) => Number(card.fields?.source_start ?? -1) >= 0).length;
const factsTotal = report?.ingestResult?.factsTotal ?? null;
const factsWithSpan = report?.ingestResult?.factsWithSpan ?? null;
const factsWithSpanPct = factsTotal ? factsWithSpan / factsTotal : null;
const cardsWithSpanPct = cards.length ? cardsWithSpan / cards.length : 0;
const coverage = report?.ingestResult?.ingestion?.coverage ?? null;

let sensible = 0;
let spanned = 0;
const spotRows = [];
for (const item of SPOT) {
  const hits = titlesMatching(item.pattern);
  const primary = pickSpotCard(item, hits);
  const sig = primary?.sig ?? 'MISSING';
  const okSig = Boolean(primary) && sig === item.want && !item.avoid.includes(sig);
  const span = Number(primary?.fields?.source_start ?? -1) >= 0;
  if (okSig) sensible += 1;
  if (span) spanned += 1;
  spotRows.push({
    concept: item.id,
    cards: hits.map((card) => card.title).slice(0, 4).join(' | ') || 'MISSING',
    sig,
    span: span ? 'yes' : 'no',
    ok: okSig ? 'yes' : 'no',
  });
}

const current = {
  cards: cards.length,
  junk,
  junkRatio: cards.length ? Math.round((junk / cards.length) * 1000) / 1000 : 0,
  junkCounts,
  links: linkCount,
  linksPer100,
  learnLikeLinks: objectiveLinks,
  factsWithSpanPct: factsWithSpanPct === null ? null : Math.round(factsWithSpanPct * 1000) / 1000,
  cardsWithSpanPct: Math.round(cardsWithSpanPct * 1000) / 1000,
  duplicatePeople,
  duplicateDetail,
  spotSensibleCategory: sensible,
  spotWithSpan: spanned,
  coverage,
  fullyRead: report?.ingestResult?.ingestion?.fullyRead ?? null,
};

function pct(value) {
  if (value === null || value === undefined) return 'n/a';
  return `${Math.round(value * 1000) / 10}%`;
}

console.log('OpenStax Psychology 2e quality');
console.log('');
console.log('| Measure | Before (cd35b19) | After |');
console.log('|---|---:|---:|');
console.log(`| Cards (excluding the starter card) | ${BASELINE.cards} | ${current.cards} |`);
console.log(`| Junk ratio | ~25% | ${pct(current.junkRatio)} (${current.junk}) |`);
console.log(`| Links | ${BASELINE.links} | ${current.links} |`);
console.log(`| Links per 100 sentences | ${BASELINE.linksPer100} | ${current.linksPer100 ?? 'n/a'} |`);
console.log(`| Facts with a source span | 7% | ${pct(current.factsWithSpanPct)} |`);
console.log(`| Cards with a source span | 4.8% | ${pct(current.cardsWithSpanPct)} |`);
console.log(`| Duplicate people (Freud, Pavlov, Piaget, Skinner) | ${BASELINE.duplicatePeople} | ${current.duplicatePeople} |`);
console.log(`| Spot-check concepts with a sensible category | 0 / 10 | ${current.spotSensibleCategory} / 10 |`);
console.log(`| Spot-check concepts with a source span | 1 / 10 | ${current.spotWithSpan} / 10 |`);
console.log(`| Book coverage | 100% | ${coverage === null ? 'n/a' : pct(coverage)} |`);
console.log('');
console.log('Junk breakdown:', JSON.stringify(current.junkCounts));
if (duplicateDetail.length) console.log('Still split:', duplicateDetail.join('; '));
console.log('');
console.log('| Concept | Card(s) | Category | Span | Sensible |');
console.log('|---|---|---|---|---|');
for (const row of spotRows) {
  console.log(`| ${row.concept} | ${row.cards} | ${row.sig} | ${row.span} | ${row.ok} |`);
}

const improved = current.junkRatio < 0.12
  && current.duplicatePeople < BASELINE.duplicatePeople
  && current.cardsWithSpanPct > 0.4
  && current.spotSensibleCategory >= 8
  && (current.factsWithSpanPct === null || current.factsWithSpanPct > 0.4);
console.log('');
console.log(improved ? 'Quality improved on junk, duplicates, categories, and spans.' : 'Quality is not clearly ahead of the baseline yet.');
process.exit(improved ? 0 : 2);
