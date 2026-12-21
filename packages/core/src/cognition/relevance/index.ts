// @target: /packages/core/src/cognition/relevance/index.ts [new file] | @lang: typescript | @theory: Information Theory & Causal Relevance
// @intent: Opt-in barrel export for Phase 7D 4-framework mathematical relevance hybrid (Norse codename: **Forseti**; NCD, CMI, Information Bottleneck, Pearl do-calculus ACE, BM25 front-door) plus Phase 7C Echo State cooling (**Niflheim** / `echoStateCooling.ts`).

import { computeNcdMilli, scoreTemplateCompressionSavings } from './ncd';
import {
  computeConditionalMutualInformationMilli,
  computeMutualInformationMilli,
  deduplicateHorizonByCmi,
  scoreCardResidualInfoMilli,
  tokenizeRelevanceTerms,
} from './cmi';
import {
  computeInformationBottleneckMilli,
  scoreLidBottleneckMilli,
} from './informationBottleneck';
import { evaluateDoCalculusAce } from './pearlAce';
import { rankByHybridRelevance, scoreBm25FrontDoorMilli } from './hybridScorer';

export * from './ncd';
export * from './cmi';
export * from './informationBottleneck';
export * from './pearlAce';
export * from './hybridScorer';
export * from './echoStateCooling';

/** Norse organ codename for `cognition/relevance/` (4-framework relevance arbiter). */
export const FORSETI_CODENAME = 'Forseti' as const;

/** Forseti (Arbiter of Justice & Relevance) — ASCII-safe Norse codename namespace for `cognition/relevance/`. */
export const Forseti = {
  codename: FORSETI_CODENAME,
  computeNcdMilli,
  scoreTemplateCompressionSavings,
  tokenizeRelevanceTerms,
  computeMutualInformationMilli,
  computeConditionalMutualInformationMilli,
  scoreCardResidualInfoMilli,
  deduplicateHorizonByCmi,
  computeInformationBottleneckMilli,
  scoreLidBottleneckMilli,
  evaluateDoCalculusAce,
  scoreBm25FrontDoorMilli,
  rankByHybridRelevance,
} as const;
