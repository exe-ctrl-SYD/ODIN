// SPDX-License-Identifier: Apache-2.0
// @target: /scripts/wave-df-2-bragi-neutral-fallback.test.mjs | @lang: javascript | @theory: Domain-Neutral Bragi Realization & ASCII-Safe Code Identifier Focus Recovery
// @intent: Verify DF-2.1 and DF-2.2 using strictly repo-agnostic synthetic technical/lore fixtures, Bragi determinism hashes, dual-locale byte parity, and MCP tools/list ceilings under the 96 MB heap gate.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const coreUrl = pathToFileURL(path.join(rootDir, 'packages', 'core', 'dist', 'index.js')).href;
const lingUrl = pathToFileURL(path.join(rootDir, 'packages', 'linguistics', 'dist', 'index.js')).href;
const mcpUrl = pathToFileURL(path.join(rootDir, 'packages', 'mcp', 'dist', 'index.js')).href;

const { YggdrasilLexicalGraph } = await import(coreUrl);
const {
  isCodeIdentifierToken,
  synthesizeScoredSentence,
  runAdvisoryBragiSagaRoundTrip,
} = await import(lingUrl);
const { createHeadlessOdinSession, createOdinMcpServer } = await import(mcpUrl);

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

test('DF-2.1: technical and default CPT contexts use domain-neutral complement without lore leakage', () => {
  const lex = new YggdrasilLexicalGraph();

  // Technical identifiers across TEC and default CPT contexts
  const techCases = [
    { focusTerm: 'TokenParser', targetSig: 'TEC', promptText: 'TokenParser validates headers.' },
    { focusTerm: 'parseConfig', targetSig: 'CPT', promptText: 'function parseConfig() returns normalized settings.' },
    { focusTerm: 'sync_state', targetSig: 'CPT', promptText: 'sync_state coordinates updates.' },
    { focusTerm: 'module', targetSig: 'TEC', promptText: 'This module tracks status.' },
  ];

  for (const tc of techCases) {
    const a = synthesizeScoredSentence({ ...tc, seed: 'df2-det-1', lexicon: lex });
    const b = synthesizeScoredSentence({ ...tc, seed: 'df2-det-1', lexicon: lex });
    assert.equal(sha256(a.text), sha256(b.text), `Determinism hash mismatch for ${tc.focusTerm}`);
    assert.equal(a.text.toLowerCase().includes('lore & history'), false, `Unexpected lore leak for ${tc.focusTerm}: ${a.text}`);
    assert.equal(a.text.toLowerCase().includes('the lore'), false, `Unexpected lore phrase for ${tc.focusTerm}: ${a.text}`);
    assert.ok(
      a.text.includes('its target scope') || a.text.includes('its target context') || !a.text.includes(' domain'),
      `Expected domain-neutral complement for ${tc.focusTerm}, got: ${a.text}`,
    );
  }

  // Distinct SVO object is still preferred over fallback
  const svo = synthesizeScoredSentence({
    focusTerm: 'lantern',
    targetSig: 'ITM',
    promptText: 'The lantern illuminates the dark harbor.',
    seed: 'df2-svo',
    lexicon: lex,
  });
  assert.ok(svo.text.includes('dark harbor'), `Expected SVO object "dark harbor" in: ${svo.text}`);
  assert.equal(svo.text.toLowerCase().includes('lore & history'), false);
  assert.equal(svo.text.includes('its target scope'), false);
  assert.equal(svo.text.includes('its target context'), false);

  // Explicit lore prompt still retains the lore & history domain phrasing
  const lore = synthesizeScoredSentence({
    focusTerm: 'chronicle',
    targetSig: 'LOR',
    promptText: 'An ancient chronicle.',
    seed: 'df2-lore',
    lexicon: lex,
  });
  assert.ok(lore.text.toLowerCase().includes('the lore & history domain'), `Expected explicit lore domain phrasing, got: ${lore.text}`);
});

test('DF-2.2: code identifiers preserve exact casing/underscores and recover focus in round-trip', () => {
  assert.equal(isCodeIdentifierToken('TokenParser'), true);
  assert.equal(isCodeIdentifierToken('InitIndex'), true);
  assert.equal(isCodeIdentifierToken('parseConfig'), true);
  assert.equal(isCodeIdentifierToken('parse_config'), true);
  assert.equal(isCodeIdentifierToken('lantern'), false);
  assert.equal(isCodeIdentifierToken('stone bridge'), false);

  const lex = new YggdrasilLexicalGraph();
  const idents = ['TokenParser', 'InitIndex', 'parseConfig', 'initIndex', 'parse_config', 'init_index'];
  for (const sig of ['TEC', 'CPT']) {
    for (const ident of idents) {
      const rt = runAdvisoryBragiSagaRoundTrip({
        focusTitle: ident,
        targetSig: sig,
        promptText: `${ident} processes records.`,
        seed: `df2-${sig}-${ident}`,
        lexicon: lex,
      });
      assert.equal(rt.mode, 'read-only-advisory');
      assert.equal(rt.autoScarringEnabled, false);
      assert.equal(rt.scarsApplied, 0);
      assert.ok(rt.synthesizedText.includes(ident), `Expected verbatim identifier "${ident}" in: ${rt.synthesizedText}`);
      assert.equal(rt.synthesizedText.startsWith('An entity'), false, `Identifier collapsed to entity: ${rt.synthesizedText}`);
      assert.equal(rt.synthesizedText.toLowerCase().includes('lore & history'), false, `Lore leak for ${ident}: ${rt.synthesizedText}`);
      assert.equal(rt.focusRecovered, true, `Expected focusRecovered=true for ${ident} (${sig}): ${rt.synthesizedText}`);
      assert.deepEqual(rt.discrepancies, [], `Unexpected discrepancies for ${ident}: ${rt.discrepancies}`);
    }
  }
});

test('DF-2 invariants: dual-locale byte parity and MCP tools/list ceilings', async () => {
  const parityScript = `
    import { YggdrasilLexicalGraph } from ${JSON.stringify(coreUrl)};
    import { synthesizeScoredSentence, runAdvisoryBragiSagaRoundTrip } from ${JSON.stringify(lingUrl)};
    const lex = new YggdrasilLexicalGraph();
    const items = ['InitIndex', 'INIT_ITEM', 'parseConfig', 'parse_config', 'lantern'];
    const out = items.map((focus) => ({
      focus,
      synth: synthesizeScoredSentence({ focusTerm: focus, targetSig: focus === 'lantern' ? 'ITM' : 'TEC', promptText: focus + ' runs.', seed: 'df2-loc', lexicon: lex }).text,
      rt: runAdvisoryBragiSagaRoundTrip({ focusTitle: focus, targetSig: focus === 'lantern' ? 'ITM' : 'TEC', promptText: focus + ' runs.', seed: 'df2-loc', lexicon: lex }),
    }));
    process.stdout.write(JSON.stringify(out));
  `;
  const runLocale = (loc) =>
    execFileSync(
      process.execPath,
      ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', parityScript],
      { cwd: rootDir, env: { ...process.env, LC_ALL: loc, LANG: loc }, encoding: 'utf8' },
    );
  assert.equal(runLocale('C'), runLocale('tr_TR.UTF-8'));

  const cases = [
    ['full', { profile: 'full', readOnly: false }, 22500],
    ['lite', { profile: 'lite', readOnly: false }, 10800],
    ['lite --read-only', { profile: 'lite', readOnly: true }, 5800],
  ];
  for (const [label, sec, ceiling] of cases) {
    const tmpDir = makeTempDir('odin-df2-mcp-');
    const session = createHeadlessOdinSession({ dataRootDir: tmpDir, security: sec });
    const server = createOdinMcpServer(session);
    try {
      const res = await server.router.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
      const size = JSON.stringify(res.result.tools).length;
      assert.ok(size <= ceiling, `${label} tools/list = ${size} > ${ceiling}`);
    } finally {
      session.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
});
