// @target: /packages/core/src/legacy/universalContainer.ts [new file] | @lang: typescript | @theory: Type Theory
// @intent: Preserved legacy VTT UniversalContainer schema, extractor, and bidirectional CognitiveNode adapters.

export {
  UniversalContainerSchema,
  UniversalIdentitySchema,
  UniversalAttributesSchema,
  UniversalVitalSchema,
  UniversalMorphologySchema,
  UniversalEnvelopeSchema,
  UniversalPsychologySchema,
  UniversalDemeanorSchema,
  UniversalSocialMatrixSchema,
  UniversalSpatialSchema,
  UniversalContentsSchema,
  type UniversalContainer,
  type UniversalContainerShape,
} from '../ucs/schemas';
export {
  extractUniversalContainer,
  configureUniversalContainerPorts,
  getUniversalContainerNuidPort,
} from '../ucs/extractUniversalContainer';
export {
  toLegacyUniversalContainer,
  fromLegacyUniversalContainer,
} from '../ucs/cognitiveNodeSchema';
