// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/src/cognition/reasoning/index.ts | @lang: typescript | @theory: Deterministic Reasoning Layer Barrel
// @intent: Public barrel exports for Phase R1+ deterministic reasoning primitives (claim types, tokenizer, neutral word tables, and sealed-safe claim extractor).

export * from './claimTypes';
export * from './claimTokenizer';
export * from './wordTables';
export * from './claimExtractor';
export * from './narratorBinding';
export * from './contradictionChecker';
export * from './questionAnswerer';
