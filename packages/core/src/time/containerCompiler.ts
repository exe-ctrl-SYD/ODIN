// @target: /packages/core/src/time/containerCompiler.ts [new file] | @lang: typescript | @theory: Type Theory
// @intent: Re-export CognitiveNodeView / extractCognitiveNode alongside legacy UniversalContainer for ECS compilation.

export {
  extractCognitiveNode,
  extractUniversalContainer,
  type UniversalContainer,
} from '../ucs/extractUniversalContainer';
export type { CognitiveNodeView } from '../ucs/cognitiveNodeSchema';
