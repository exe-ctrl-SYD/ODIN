import { parentPort, workerData } from 'node:worker_threads';
import {
  analyzeLargeProseInChunksAsync,
  analyzeProseWithTextacy,
} from '../../packages/linguistics/dist/index.js';

async function run() {
  const { rawText = '', sourceDoc = 'ingest', maxChunkChars = 16000 } = workerData ?? {};
  if (rawText.length > maxChunkChars) {
    const result = await analyzeLargeProseInChunksAsync(rawText, {
      maxChunkChars,
      sourceDoc,
      onChunkProgress: (info) => {
        parentPort?.postMessage({ type: 'progress', info });
      },
    });
    parentPort?.postMessage({ type: 'done', result });
    return;
  }

  parentPort?.postMessage({
    type: 'progress',
    info: { chunksDone: 0, totalChunks: 1, entitiesSoFar: 0, triplesSoFar: 0, sampledChars: 0 },
  });
  const result = analyzeProseWithTextacy(rawText, { sourceDoc });
  parentPort?.postMessage({
    type: 'progress',
    info: {
      chunksDone: 1,
      totalChunks: 1,
      entitiesSoFar: result.entities.length,
      triplesSoFar: result.svoTriples.length,
      sampledChars: rawText.length,
    },
  });
  parentPort?.postMessage({ type: 'done', result });
}

run().catch((err) => {
  parentPort?.postMessage({
    type: 'error',
    message: err instanceof Error ? err.message : String(err),
  });
});
