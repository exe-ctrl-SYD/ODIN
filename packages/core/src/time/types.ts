// @target: /packages/core/src/time/types.ts [new file] | @lang: typescript | @theory: Data-Oriented Design & Entity Component System
// @intent: Defines flat, typed ECS component pools, entity queries, and delta schemas for the Crucible Engine.

import type { RSPTrace } from '../sim/rsp/types';

export const GRID_CELL_SIZE = 40;

export type EntityId = string;

export interface IdentityComponent {
  entityId: EntityId;
  title: string;
  sigil: string;
  phylum: string;
  mark: string;
  sourceType: string;
  checksum: string;
  createdAt: number;
  updatedAt: number;
}

export interface AttributeValue {
  key: string;
  base: number;
  modifier: number;
  current: number;
}

export interface AttributesComponent {
  entityId: EntityId;
  stats: Record<string, AttributeValue>;
}

export interface VitalsComponent {
  entityId: EntityId;
  healthCurrent: number;
  healthCeiling: number;
  stressCurrent: number;
  stressCeiling: number;
  energyCurrent: number;
  energyCeiling: number;
  isDepleted: boolean;
  isIncapacitated: boolean;
}

export interface MorphologyComponent {
  entityId: EntityId;
  formFactor: string;
  sizeCategory:
    | 'Microscopic'
    | 'Tiny'
    | 'Small'
    | 'Medium'
    | 'Large'
    | 'Huge'
    | 'Gargantuan'
    | 'Colossal'
    | string;
  primaryMaterial: string;
  density: number;
  massKg: number;
  volumeM3: number;
}

export interface EnvelopeComponent {
  entityId: EntityId;
  insulationRating: number;
  permeabilityRating: number;
  thermalConductivity: number;
  radiationShielding: number;
  corrosionResistance: number;
  containmentState?: string;
}

export interface PsychologyComponent {
  entityId: EntityId;
  temperament: string;
  primaryDrive: string;
  stressThreshold: number;
  morale: number;
  aggressionWeight: number;
  curiosityWeight: number;
  selfPreservationWeight: number;
}

export interface DemeanorComponent {
  entityId: EntityId;
  threatRating: number;
  prestige: number;
  auraDescription: string;
  visibilityRating: number;
  luminosityLux: number;
}

export interface SocialMatrixComponent {
  entityId: EntityId;
  faction: string;
  rankTitle: string;
  standingScore: number;
  alliances: string[];
  rivals: string[];
}

export interface WitnessedMemory {
  id: string;
  summary: string;
  cycleIndex?: number;
  timestamp: number;
  emotionalImprint?: string;
  sourceEventId?: string;
}

export interface KnownFact {
  factId: string;
  topic: string;
  statement: string;
  confidence: number;
  source: string;
  isSecret?: boolean;
}

export interface RumorBelief {
  id: string;
  topic: string;
  claim: string;
  sourceSpeakerId?: string;
  isFactualCanon: boolean;
  believedAccuracy: number;
}

export interface EpistemicKnowledgeComponent {
  entityId: EntityId;
  clearanceLevel: 'common' | 'guild' | 'faction_inner' | 'restricted' | 'top_secret';
  knownEntityIds: string[];
  witnessedMemories: WitnessedMemory[];
  knownFacts: Record<string, KnownFact>;
  rumorsAndBeliefs: RumorBelief[];
  forbiddenTopics: string[];
}

export interface ContentsComponent {
  entityId: EntityId;
  capacityKg: number;
  maxSlots: number;
  isLocked: boolean;
  isSealed: boolean;
  containerParentId?: EntityId;
  childEntityIds: EntityId[];
  ambientTraces: RSPTrace[];
}

export interface SpatialVectorsComponent {
  entityId: EntityId;
  zoneId: string;
  localX: number;
  localY: number;
  localZ: number;
  posX: number;
  posY: number;
  posZ: number;
  velocityX: number;
  velocityY: number;
  velocityZ: number;
  adjacentEntityIds: EntityId[];
  parentContainerId?: string | null;
}

export interface TagComponent {
  entityId: EntityId;
  tags: Set<string>;
  maskLow: number;
  maskHigh: number;
}

export interface ActionCard {
  id: string;
  name: string;
  category?: string;
  preconditions: {
    requiresTarget?: boolean;
    minDistance?: number;
    maxDistance?: number;
    requiredTags?: string[];
  };
  utilityWeights: {
    baseScore: number;
    healthFactor: number;
    threatFactor: number;
    tacticalFactor?: number;
    aggressionFactor: number;
    selfPreservationFactor: number;
  };
  tagModifiers?: Record<string, number>;
  forbiddenTags?: string[];
  timePhaseModifiers?: Partial<Record<'Dawn' | 'Day' | 'Dusk' | 'Night', number>>;
  weatherModifiers?: Partial<
    Record<'Clear' | 'Rain' | 'Storm' | 'Ash' | 'Fog' | 'Anomalous', number>
  >;
  postconditions: {
    changesTargetHealth?: number;
    changesSelfHealth?: number;
    changesDistance?: number;
    changesTargetHealthExpr?: string;
    changesSelfHealthExpr?: string;
    addsTargetTags?: string[];
    removesTargetTags?: string[];
    addsSelfTags?: string[];
    removesSelfTags?: string[];
  };
}

export interface BehaviorsComponent {
  entityId: EntityId;
  actionCards: ActionCard[];
  activeActionId?: string;
}

export interface WorldCoreComponent {
  entityId: EntityId;
  timeOfDay: number;
  timePhase: 'Dawn' | 'Day' | 'Dusk' | 'Night';
  globalThreatLevel: number;
  weather: 'Clear' | 'Rain' | 'Storm' | 'Ash' | 'Fog' | 'Anomalous';
  worldTension: number;
  globalFlags: Record<string, boolean>;
  globalVariables: Record<string, number>;
  aiModifiers?: Record<string, Record<string, number>>;
}

export interface ComponentMap {
  identity: IdentityComponent;
  attributes: AttributesComponent;
  vitals: VitalsComponent;
  morphology: MorphologyComponent;
  envelope: EnvelopeComponent;
  psychology: PsychologyComponent;
  demeanor: DemeanorComponent;
  socialMatrix: SocialMatrixComponent;
  contents: ContentsComponent;
  spatial: SpatialVectorsComponent;
  behaviors: BehaviorsComponent;
  tags: TagComponent;
  worldCore: WorldCoreComponent;
  knowledge: EpistemicKnowledgeComponent;
}

export type ComponentType = keyof ComponentMap;

export interface EntityQuery {
  allComponents?: ComponentType[];
  anyComponents?: ComponentType[];
  noneComponents?: ComponentType[];
  allTags?: string[];
  anyTags?: string[];
  noneTags?: string[];
}

export interface EntityDelta {
  tick: number;
  entityId: EntityId;
  component: ComponentType;
  path: string;
  prev: unknown;
  next: unknown;
  systemName: string;
  timestamp: number;
}
