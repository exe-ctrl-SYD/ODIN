// @target: /packages/core/src/kernel/canonicalJson.ts [new file] | @lang: typescript | @theory: Type Theory & Determinism
// @intent: Provide deterministic canonical JSON sorting and stringification without importing heavy card/template registries.

import { compareCodeUnit } from './fixedMath';

export function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeJson);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => compareCodeUnit(left, right))
        .map(([key, nested]) => [key, canonicalizeJson(nested)]),
    );
  }
  return value;
}

export function stableJsonStringify(value: unknown, space?: number): string {
  return JSON.stringify(canonicalizeJson(value), null, space);
}
