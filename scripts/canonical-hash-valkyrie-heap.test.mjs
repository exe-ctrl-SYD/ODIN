// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/canonical-hash-valkyrie-heap.test.mjs | @lang: javascript | @theory: 96 MB Heap Budget & Speculative Branching
// @intent: Verify odin_valkyrie branch succeeds under --max-old-space-size=96 --max-semi-space-size=2 on a synthetic 12,000+ card vault after streamed canonical hashing.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  createHeadlessOdinSession,
  createOdinMcpServer,
} from '../packages/mcp/dist/index.js';

const CARD_COUNT = 12688;
const thisFile = fileURLToPath(import.meta.url);

function heapCapActive() {
  return process.execArgv.some((arg) => arg.includes('max-old-space-size=96'));
}

test('odin_valkyrie branch succeeds under 96 MB on a 12,688-card vault', async () => {
  if (!heapCapActive()) {
    execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', thisFile],
      { stdio: 'inherit', env: process.env },
    );
    return;
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'odin-canon-hash-heap-'));
  const session = createHeadlessOdinSession({
    dataRootDir: dir,
    workspaceId: 'hash_heap',
    security: {
      maxRole: 'creator',
      defaultObserver: 'creator:test',
      readOnly: false,
      crucibleOptOut: true,
    },
  });
  const server = createOdinMcpServer(session);
  try {
    const engine = session.getEngine();
    const worldId = session.getWorldId();
    engine.commands.card.create({
      worldId,
      actor: 'creator:test',
      card: {
        id: 'ODIN-CPT-SCOPE',
        nuid: 'ODIN-CPT-SCOPE',
        title: 'Heap Scope Root',
        sig: 'CPT',
        type: 'CPT',
        templateId: 'concept',
        content: 'Scoped Valkyrie root.',
        tags: [],
        fields: {},
      },
    });
    for (let i = 0; i < CARD_COUNT; i += 1) {
      engine.commands.card.create({
        worldId,
        actor: 'creator:test',
        card: {
          id: `ODIN-CPT-H_${i}`,
          nuid: `ODIN-CPT-H_${i}`,
          title: i === 42 ? 'İstanbul focal 😀' : `HeapNode_${i}`,
          sig: 'CPT',
          type: 'CPT',
          templateId: 'concept',
          content: i === 42 ? 'Türkçe İ/ı focal card for Valkyrie branch.' : `Filler card ${i}.`,
          tags: [],
          fields: {},
          ...(i === 42 ? { parentPlaceNuid: 'ODIN-CPT-SCOPE' } : {}),
        },
      });
    }
    engine.commands.link.create({
      worldId,
      actor: 'creator:test',
      link: {
        id: 'l-heap-scope',
        sourceNuid: 'ODIN-CPT-SCOPE',
        targetNuid: 'ODIN-CPT-H_42',
        relationshipType: 'contains',
        axis: 'spatial',
        direction: 'forward',
      },
    });

    const hashBefore = engine.queries.canonicalHash({ worldId });
    assert.match(hashBefore, /^[0-9a-f]{64}$/);

    let seq = 1;
    const branchRes = await server.router.handleMessage({
      jsonrpc: '2.0',
      id: seq++,
      method: 'tools/call',
      params: {
        name: 'odin_valkyrie',
        arguments: {
          action: 'branch',
          focalEntity: 'ODIN-CPT-H_42',
          goal: 'audit scoped streamed canonical hash heap',
        },
      },
    });
    assert.equal(branchRes.result.isError, undefined);
    assert.equal(branchRes.result.structuredContent.ok, true);
    assert.equal(engine.queries.canonicalHash({ worldId }), hashBefore);
  } finally {
    try { session.close?.(); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
