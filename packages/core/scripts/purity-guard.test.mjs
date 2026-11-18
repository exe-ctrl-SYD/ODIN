// @target: /packages/core/scripts/purity-guard.test.mjs [new file] | @lang: javascript | @theory: Automata Theory
// @intent: Locks the core purity guard so a banned global, a play import, or an app import fails the check.

import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { coreSrc, lintSource } from './purity-guard.mjs';

const file = path.join(coreSrc, 'guard-fixture.ts');

function messages(source) {
  return lintSource(file, source).map((violation) => violation.message);
}

test('banned globals fail', () => {
  for (const sample of [
    'localStorage.getItem("x")',
    'window.location',
    'fetch("/api")',
    'const n = Math.random()',
    'const t = Date.now()',
    'const stamp = new Date().toISOString()',
    'import React from "react"',
    'import { PLAY_MODULE_ID } from "@workspace/play"',
    'import { lore } from "../../../../artifacts/canvas-app/src/lib/loreTypes"',
    'export { x } from "@workspace/api-client-react"',
  ]) {
    assert.ok(messages(sample).length > 0, sample);
  }
});

test('ordinary maths, zod, and comments pass', () => {
  const source = `
    import { z } from 'zod';
    import { parseLoreScript } from './lorescript/parseLoreScript';
    // The app reads localStorage and calls new Date(). This comment must not trip the guard.
    const label = "window";
    export const n = Math.floor(Math.abs(-1.5));
    export const schema = z.number();
    void parseLoreScript;
  `;
  assert.deepEqual(messages(source), []);
});

test('suppressions are rejected even without a banned call', () => {
  const found = messages('// eslint-disable-next-line no-restricted-globals\nexport const ok = 1;\n');
  assert.equal(found.length, 1);
  assert.match(found[0], /suppression/);
});
