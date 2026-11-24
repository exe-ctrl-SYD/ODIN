// Manual CLI runner for Odin's 3-pillar benchmarks (Book 11-metric suite, Coding AI suite, Writer worldbuilding suite).
import fs from 'node:fs';
import path from 'node:path';
import {
  buildDefaultCodingBenchmarkSpec,
  buildDefaultWriterBenchmarkSpec,
  evaluateBookBenchmark,
  runCodingAiBenchmark,
  runWriterWorldBenchmark,
} from '../packages/linguistics/dist/index.js';

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && idx + 1 < process.argv.length ? process.argv[idx + 1] : null;
}

const suite = getArg('--suite') ?? 'all';
const bookPath = getArg('--book');

async function main() {
  const results = {};

  if (suite === 'book' || suite === 'all') {
    const sampleProse =
      bookPath && fs.existsSync(path.resolve(bookPath))
        ? fs.readFileSync(path.resolve(bookPath), 'utf8')
        : [
            'Edmond Dantès sailed into Marseille aboard the Pharaon.',
            'Mercédès awaited Edmond Dantès beside the Catalan cove.',
            'Abbé Faria taught Edmond Dantès mathematics inside the Château d\u2019If.',
          ].join(' ');
    results.book = evaluateBookBenchmark({
      text: sampleProse,
      sourceDoc: bookPath ? path.basename(bookPath) : 'sample-book',
      expectedNames: bookPath ? [] : ['Edmond Dantès', 'Mercédès', 'Abbé Faria'],
      goldRelations: bookPath
        ? []
        : [{ subject: 'Abbé Faria', relation: 'taught', object: 'Edmond Dantès' }],
      questions: [
        {
          id: 'q1',
          prompt: 'Who taught Edmond Dantès inside the Château d\u2019If?',
          expectedKeywords: ['Abbé Faria', 'Edmond'],
        },
        {
          id: 'q-unans',
          prompt: 'What is the orbital period of Kepler-442b?',
          expectAbstain: true,
        },
      ],
    });
  }

  if (suite === 'coding' || suite === 'all') {
    results.coding = await runCodingAiBenchmark(buildDefaultCodingBenchmarkSpec());
  }

  if (suite === 'writer' || suite === 'all') {
    results.writer = runWriterWorldBenchmark(buildDefaultWriterBenchmarkSpec());
  }

  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
