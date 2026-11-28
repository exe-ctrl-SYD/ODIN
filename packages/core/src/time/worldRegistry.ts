// @target: /packages/core/src/time/worldRegistry.ts [new file] | @lang: typescript | @theory: Data-Oriented Design (DOD) & ECS
// @intent: Provide flat Data-Oriented Component Pool storage for ECS entities with zero embedded business logic.

import {
  type EntityId,
  type ComponentMap,
  type ComponentType,
  type EntityQuery,
  type IdentityComponent,
  type AttributesComponent,
  type VitalsComponent,
  type MorphologyComponent,
  type EnvelopeComponent,
  type PsychologyComponent,
  type DemeanorComponent,
  type SocialMatrixComponent,
  type ContentsComponent,
  type SpatialVectorsComponent,
  type BehaviorsComponent,
  type WorldCoreComponent,
  type TagComponent,
  type EpistemicKnowledgeComponent,
} from './types';
import { computeTagBitmasks, hasAllTags, hasAnyTag } from '../tags/tagRegistry';
import {
  extractUniversalContainer,
  computeContainerChecksum,
  type UniversalContainer,
} from '../ucs/extractUniversalContainer';
import {
  type CognitiveNodeView,
  fromLegacyUniversalContainer,
} from '../ucs/cognitiveNodeSchema';

export interface WorldSnapshot {
  version: '1.0.0';
  timestamp: number;
  entityCount: number;
  components: {
    identity: Record<EntityId, IdentityComponent>;
    attributes: Record<EntityId, AttributesComponent>;
    vitals: Record<EntityId, VitalsComponent>;
    morphology: Record<EntityId, MorphologyComponent>;
    envelope: Record<EntityId, EnvelopeComponent>;
    psychology: Record<EntityId, PsychologyComponent>;
    demeanor: Record<EntityId, DemeanorComponent>;
    socialMatrix: Record<EntityId, SocialMatrixComponent>;
    contents: Record<EntityId, ContentsComponent>;
    spatial: Record<EntityId, SpatialVectorsComponent>;
    behaviors: Record<EntityId, BehaviorsComponent>;
    worldCore: Record<EntityId, WorldCoreComponent>;
    tags: Record<EntityId, { tags: string[]; maskLow: number; maskHigh: number }>;
    knowledge?: Record<EntityId, EpistemicKnowledgeComponent>;
  };
}

export class WorldRegistry {
  // Flat component stores (Structure-of-Arrays layout)
  private identityStore: Map<EntityId, IdentityComponent> = new Map();
  private attributesStore: Map<EntityId, AttributesComponent> = new Map();
  private vitalsStore: Map<EntityId, VitalsComponent> = new Map();
  private morphologyStore: Map<EntityId, MorphologyComponent> = new Map();
  private envelopeStore: Map<EntityId, EnvelopeComponent> = new Map();
  private psychologyStore: Map<EntityId, PsychologyComponent> = new Map();
  private demeanorStore: Map<EntityId, DemeanorComponent> = new Map();
  private socialMatrixStore: Map<EntityId, SocialMatrixComponent> = new Map();
  private contentsStore: Map<EntityId, ContentsComponent> = new Map();
  private spatialStore: Map<EntityId, SpatialVectorsComponent> = new Map();
  private behaviorsStore: Map<EntityId, BehaviorsComponent> = new Map();
  private worldCoreStore: Map<EntityId, WorldCoreComponent> = new Map();
  private tagStore: Map<EntityId, TagComponent> = new Map();
  private knowledgeStore: Map<EntityId, EpistemicKnowledgeComponent> = new Map();

  // All active entity IDs
  private entityIds: Set<EntityId> = new Set();
  private logicalTick = 0;
  private readonly clock: () => number;

  public constructor(options?: { clock?: () => number }) {
    this.clock = options?.clock ?? (() => {
      this.logicalTick += 1;
      return this.logicalTick;
    });
  }

  /**
   * Spawns an empty Entity ID in the world registry.
   */
  public createEntity(entityId: EntityId): EntityId {
    this.entityIds.add(entityId);
    return entityId;
  }

  /**
   * Removes an entity and purges all associated components across pools.
   */
  public removeEntity(entityId: EntityId): boolean {
    if (!this.entityIds.has(entityId)) return false;

    this.entityIds.delete(entityId);
    this.identityStore.delete(entityId);
    this.attributesStore.delete(entityId);
    this.vitalsStore.delete(entityId);
    this.morphologyStore.delete(entityId);
    this.envelopeStore.delete(entityId);
    this.psychologyStore.delete(entityId);
    this.demeanorStore.delete(entityId);
    this.socialMatrixStore.delete(entityId);
    this.contentsStore.delete(entityId);
    this.spatialStore.delete(entityId);
    this.behaviorsStore.delete(entityId);
    this.worldCoreStore.delete(entityId);
    this.tagStore.delete(entityId);
    this.knowledgeStore.delete(entityId);
    // An entity may be an attached object or an adjacency target. Remove only
    // the dangling ownership/reference, never implicitly delete another entity.
    for (const contents of this.contentsStore.values()) {
      if (contents.containerParentId === entityId) delete contents.containerParentId;
      contents.childEntityIds = contents.childEntityIds.filter(childId => childId !== entityId);
    }
    for (const spatial of this.spatialStore.values()) {
      spatial.adjacentEntityIds = spatial.adjacentEntityIds.filter(adjacentId => adjacentId !== entityId);
    }

    return true;
  }

  /**
   * Returns total registered entities.
   */
  public get count(): number {
    return this.entityIds.size;
  }

  /**
   * Returns an array of all active Entity IDs.
   */
  public getAllEntities(): EntityId[] {
    return Array.from(this.entityIds).sort();
  }

  /**
   * Sets or replaces a component in its dedicated pool.
   */
  public setComponent<T extends ComponentType>(
    entityId: EntityId,
    type: T,
    component: ComponentMap[T],
  ): void {
    this.entityIds.add(entityId);

    switch (type) {
      case 'identity':
        this.identityStore.set(entityId, component as IdentityComponent);
        break;
      case 'attributes':
        this.attributesStore.set(entityId, component as AttributesComponent);
        break;
      case 'vitals':
        this.vitalsStore.set(entityId, component as VitalsComponent);
        break;
      case 'morphology':
        this.morphologyStore.set(entityId, component as MorphologyComponent);
        break;
      case 'envelope':
        this.envelopeStore.set(entityId, component as EnvelopeComponent);
        break;
      case 'psychology':
        this.psychologyStore.set(entityId, component as PsychologyComponent);
        break;
      case 'demeanor':
        this.demeanorStore.set(entityId, component as DemeanorComponent);
        break;
      case 'socialMatrix':
        this.socialMatrixStore.set(entityId, component as SocialMatrixComponent);
        break;
      case 'contents':
        this.contentsStore.set(entityId, component as ContentsComponent);
        break;
      case 'spatial':
        this.spatialStore.set(entityId, component as SpatialVectorsComponent);
        break;
      case 'behaviors':
        this.behaviorsStore.set(entityId, component as BehaviorsComponent);
        break;
      case 'worldCore':
        this.worldCoreStore.set(entityId, component as WorldCoreComponent);
        break;
      case 'tags':
        this.tagStore.set(entityId, component as TagComponent);
        break;
      case 'knowledge':
        this.knowledgeStore.set(entityId, component as EpistemicKnowledgeComponent);
        break;
    }
  }

  /**
   * Retrieves a component from its pool.
   */
  public getComponent<T extends ComponentType>(
    entityId: EntityId,
    type: T,
  ): ComponentMap[T] | undefined {
    switch (type) {
      case 'identity':
        return this.identityStore.get(entityId) as ComponentMap[T] | undefined;
      case 'attributes':
        return this.attributesStore.get(entityId) as ComponentMap[T] | undefined;
      case 'vitals':
        return this.vitalsStore.get(entityId) as ComponentMap[T] | undefined;
      case 'morphology':
        return this.morphologyStore.get(entityId) as ComponentMap[T] | undefined;
      case 'envelope':
        return this.envelopeStore.get(entityId) as ComponentMap[T] | undefined;
      case 'psychology':
        return this.psychologyStore.get(entityId) as ComponentMap[T] | undefined;
      case 'demeanor':
        return this.demeanorStore.get(entityId) as ComponentMap[T] | undefined;
      case 'socialMatrix':
        return this.socialMatrixStore.get(entityId) as ComponentMap[T] | undefined;
      case 'contents':
        return this.contentsStore.get(entityId) as ComponentMap[T] | undefined;
      case 'spatial':
        return this.spatialStore.get(entityId) as ComponentMap[T] | undefined;
      case 'behaviors':
        return this.behaviorsStore.get(entityId) as ComponentMap[T] | undefined;
      case 'worldCore':
        return this.worldCoreStore.get(entityId) as ComponentMap[T] | undefined;
      case 'tags':
        return this.tagStore.get(entityId) as ComponentMap[T] | undefined;
      case 'knowledge':
        return this.knowledgeStore.get(entityId) as ComponentMap[T] | undefined;
      default:
        return undefined;
    }
  }

  /**
   * Checks if an entity possesses a given component.
   */
  public hasComponent(entityId: EntityId, type: ComponentType): boolean {
    return this.getComponent(entityId, type) !== undefined;
  }

  /**
   * Attaches a tag to an entity, recalculating its bitmasks immediately.
   */
  public addTag(entityId: EntityId, tag: string): void {
    let tagComp = this.tagStore.get(entityId);
    if (!tagComp) {
      tagComp = {
        entityId,
        tags: new Set(),
        maskLow: 0,
        maskHigh: 0,
      };
      this.tagStore.set(entityId, tagComp);
      this.entityIds.add(entityId);
    }

    tagComp.tags.add(tag.toLowerCase());
    const { maskLow, maskHigh } = computeTagBitmasks(tagComp.tags);
    tagComp.maskLow = maskLow;
    tagComp.maskHigh = maskHigh;
  }

  /**
   * Removes a tag from an entity and recalculates its bitmasks.
   */
  public removeTag(entityId: EntityId, tag: string): void {
    const tagComp = this.tagStore.get(entityId);
    if (!tagComp) return;

    tagComp.tags.delete(tag);
    const { maskLow, maskHigh } = computeTagBitmasks(tagComp.tags);
    tagComp.maskLow = maskLow;
    tagComp.maskHigh = maskHigh;
  }

  /**
   * Queries the registry for all Entity IDs matching component and tag criteria.
   */
  public query(query: EntityQuery): EntityId[] {
    const results: EntityId[] = [];

    for (const id of this.getAllEntities()) {
      // 1. Check all required components
      if (query.allComponents && query.allComponents.length > 0) {
        let hasAll = true;
        for (const c of query.allComponents) {
          if (!this.hasComponent(id, c)) {
            hasAll = false;
            break;
          }
        }
        if (!hasAll) continue;
      }

      // 2. Check any required components
      if (query.anyComponents && query.anyComponents.length > 0) {
        let hasAny = false;
        for (const c of query.anyComponents) {
          if (this.hasComponent(id, c)) {
            hasAny = true;
            break;
          }
        }
        if (!hasAny) continue;
      }

      // 3. Check excluded components
      if (query.noneComponents && query.noneComponents.length > 0) {
        let hasForbidden = false;
        for (const c of query.noneComponents) {
          if (this.hasComponent(id, c)) {
            hasForbidden = true;
            break;
          }
        }
        if (hasForbidden) continue;
      }

      // 4. Tag filters
      const tagComp = this.tagStore.get(id);
      const entityTags = tagComp ? tagComp.tags : new Set<string>();

      if (query.allTags && query.allTags.length > 0) {
        if (!hasAllTags(entityTags, query.allTags)) continue;
      }

      if (query.anyTags && query.anyTags.length > 0) {
        if (!hasAnyTag(entityTags, query.anyTags)) continue;
      }

      if (query.noneTags && query.noneTags.length > 0) {
        if (hasAnyTag(entityTags, query.noneTags)) continue;
      }

      results.push(id);
    }

    return results;
  }

  /**
   * Exports the "Living" state of an ECS entity back into a UniversalContainer schema.
   */
  public exportUniversalContainer(entityId: string): UniversalContainer | null {
    const identity = this.identityStore.get(entityId);
    if (!identity) return null;

    const attributes = this.attributesStore.get(entityId);
    const vitals = this.vitalsStore.get(entityId);
    const morphology = this.morphologyStore.get(entityId);
    const envelope = this.envelopeStore.get(entityId);
    const psychology = this.psychologyStore.get(entityId);
    const demeanor = this.demeanorStore.get(entityId);
    const socialMatrix = this.socialMatrixStore.get(entityId);
    const contents = this.contentsStore.get(entityId);
    const spatial = this.spatialStore.get(entityId);
    const tags = this.tagStore.get(entityId);

    return {
      identity: {
        nuid: identity.entityId,
        id: identity.entityId,
        title: identity.title,
        phylum: identity.phylum,
        sigil: identity.sigil,
        mark: identity.mark,
        creator: 'ecs',
        world: 'active_simulation',
        tags: tags ? Array.from(tags.tags) : [],
      },
      attributes: attributes ? Object.fromEntries(Object.entries(attributes.stats).map(([k, v]) => [k, v.current])) : {},
      vitals: vitals ? [
        { label: 'HP', current: vitals.healthCurrent, ceiling: vitals.healthCeiling },
        { label: 'Energy', current: vitals.energyCurrent, ceiling: vitals.energyCeiling },
        { label: 'Stress', current: vitals.stressCurrent, ceiling: vitals.stressCeiling },
      ] : [],
      morphology: {
        weightKg: morphology ? morphology.massKg : 0,
        volumeM3: morphology ? morphology.volumeM3 : 0,
        primaryMaterial: morphology ? morphology.primaryMaterial : 'Unknown',
        integrityPct: vitals ? Math.round((vitals.healthCurrent / Math.max(vitals.healthCeiling, 1)) * 100) : 100,
        color: 'None',
      },
      envelope: {
        insulationType: 'Standard',
        permeabilityRating: envelope ? envelope.permeabilityRating : 1.0,
        environmentalResistances: [],
        containmentState: 'Sealed',
      },
      psychology: {
        primaryDrive: psychology ? psychology.primaryDrive : 'Survival',
        alignment: psychology ? psychology.temperament : 'Neutral',
        utilityWeights: {},
        behavioralTags: tags ? Array.from(tags.tags).filter(t => t.startsWith('beh-')) : [],
      },
      demeanor: {
        threatRating: demeanor ? demeanor.threatRating : 0,
        sensoryResonance: demeanor ? demeanor.auraDescription : 'None',
        perceivedStance: 'Neutral',
      },
      socialMatrix: {
        faction: socialMatrix ? socialMatrix.faction : 'Unaligned',
        hierarchyRank: socialMatrix ? socialMatrix.rankTitle : 'Operative',
        reputationScore: socialMatrix ? socialMatrix.standingScore : 50,
        allegiances: socialMatrix ? socialMatrix.alliances : [],
        debts: socialMatrix ? socialMatrix.rivals : [],
      },
      contents: {
        capacity: contents ? contents.capacityKg : 0,
        slottedItems: contents ? contents.childEntityIds.map(id => ({ id, label: id })) : [],
        nestedSubEntities: [],
        ambientTraces: contents && contents.ambientTraces ? contents.ambientTraces : [],
      },
      spatial: {
        localCoordinates: { x: spatial ? spatial.posX : 0, y: spatial ? spatial.posY : 0, z: spatial ? spatial.posZ : 0 },
        parentContainerId: spatial && spatial.parentContainerId ? spatial.parentContainerId : null,
        adjacentNodes: spatial ? spatial.adjacentEntityIds : [],
        zoneContext: spatial ? spatial.zoneId : 'Global',
      },
    } as any;
  }

  public ingestLoreEntries(entries: Array<Record<string, any>>): void {
    for (const entry of entries) {
      const container = extractUniversalContainer(entry);
      const id = container.identity.nuid;
      const now = this.clock();

      this.createEntity(id);

      // Populate Category 1: Identity
      this.setComponent(id, 'identity', {
        entityId: id,
        title: container.identity.title,
        sigil: container.identity.sigil,
        phylum: container.identity.phylum,
        mark: container.identity.mark,
        sourceType: 'entry',
        checksum: computeContainerChecksum(container),
        createdAt: now,
        updatedAt: now,
      });

      // Populate Category 2: Attributes
      const statsRecord: Record<string, { key: string; base: number; modifier: number; current: number }> = {};
      for (const [k, v] of Object.entries(container.attributes)) {
        statsRecord[k] = {
          key: k,
          base: typeof v === 'number' ? v : 10,
          modifier: 0,
          current: typeof v === 'number' ? v : 10,
        };
      }
      this.setComponent(id, 'attributes', { entityId: id, stats: statsRecord });

      // Populate Category 3: Vitals
      this.setComponent(id, 'vitals', {
        entityId: id,
        healthCurrent: container.vitals.find(v => v.label.toLowerCase() === 'health' || v.label.toLowerCase() === 'hp')?.current ?? 100,
        healthCeiling: Number(container.vitals.find(v => v.label.toLowerCase() === 'health' || v.label.toLowerCase() === 'hp')?.ceiling) || 100,
        stressCurrent: container.vitals.find(v => v.label.toLowerCase() === 'stress')?.current ?? 0,
        stressCeiling: Number(container.vitals.find(v => v.label.toLowerCase() === 'stress')?.ceiling) || 10,
        energyCurrent: container.vitals.find(v => v.label.toLowerCase() === 'energy' || v.label.toLowerCase() === 'mana')?.current ?? 50,
        energyCeiling: Number(container.vitals.find(v => v.label.toLowerCase() === 'energy' || v.label.toLowerCase() === 'mana')?.ceiling) || 50,
        isDepleted: container.vitals.some(v => v.burnout),
        isIncapacitated: (container.vitals.find(v => v.label.toLowerCase() === 'health' || v.label.toLowerCase() === 'hp')?.current ?? 100) <= 0,
      });

      // Populate Category 4: Morphology
      this.setComponent(id, 'morphology', {
        entityId: id,
        formFactor: container.morphology.formFactor,
        sizeCategory: container.morphology.sizeCategory,
        primaryMaterial: container.morphology.primaryMaterial,
        density: 1.0,
        massKg: 70,
        volumeM3: 0.07,
      });

      // Populate Category 5: Envelope
      this.setComponent(id, 'envelope', {
        entityId: id,
        insulationRating: 50,
        permeabilityRating: container.envelope.permeabilityRating,
        thermalConductivity: 0.5,
        radiationShielding: 0.0,
        corrosionResistance: 0.5,
      });

      // Populate Category 6: Psychology
      this.setComponent(id, 'psychology', {
        entityId: id,
        temperament: 'Balanced',
        primaryDrive: container.psychology.primaryDrive,
        stressThreshold: 5,
        morale: 1.0,
        aggressionWeight: 0.5,
        curiosityWeight: 0.5,
        selfPreservationWeight: 0.8,
      });

      // Populate Category 7: Demeanor
      this.setComponent(id, 'demeanor', {
        entityId: id,
        threatRating: container.demeanor.threatRating,
        prestige: 1,
        auraDescription: container.demeanor.sensoryResonance,
        visibilityRating: 1.0,
        luminosityLux: 0,
      });

      // Populate Category 8: Social Matrix
      this.setComponent(id, 'socialMatrix', {
        entityId: id,
        faction: container.socialMatrix.faction,
        rankTitle: container.socialMatrix.hierarchyRank,
        standingScore: 0,
        alliances: container.socialMatrix.allegiances,
        rivals: [],
      });

      // Populate Category 9: Contents
      this.setComponent(id, 'contents', {
        entityId: id,
        capacityKg: 50,
        maxSlots: 10,
        isLocked: false,
        isSealed: false,
        childEntityIds: container.contents.slottedItems.map(i => String(i.id)),
        ambientTraces: [],
      });

      // Populate Category 10: Spatial
      this.setComponent(id, 'spatial', {
        entityId: id,
        zoneId: container.spatial.zoneContext,
        localX: container.spatial.localCoordinates.x,
        localY: container.spatial.localCoordinates.y,
        localZ: container.spatial.localCoordinates.z ?? 0,
        posX: container.spatial.localCoordinates.x,
        posY: container.spatial.localCoordinates.y,
        posZ: container.spatial.localCoordinates.z ?? 0,
        velocityX: 0,
        velocityY: 0,
        velocityZ: 0,
        adjacentEntityIds: container.spatial.adjacentNodes,
        parentContainerId: container.spatial.parentContainerId ? String(container.spatial.parentContainerId) : null,
      });

      // Populate Category 11: Behaviors
      this.setComponent(id, 'behaviors', {
        entityId: id,
        actionCards: [],
      });

      // Populate Tags
      for (const tag of container.identity.tags) {
        this.addTag(id, tag);
      }
    }
  }

  /**
   * Retrieves or initializes the global World Core singleton entity.
   */
  public getWorldCore(): WorldCoreComponent {
    const coreId = 'WORLD_CORE';
    if (!this.hasComponent(coreId, 'worldCore')) {
      const defaultCore: WorldCoreComponent = {
        entityId: coreId,
        timeOfDay: 12,
        timePhase: 'Day',
        globalThreatLevel: 0,
        weather: 'Clear',
        worldTension: 0,
        globalFlags: {},
        globalVariables: {},
      };
      this.setComponent(coreId, 'worldCore', defaultCore);
    }
    return this.getComponent(coreId, 'worldCore') as WorldCoreComponent;
  }

  public exportSnapshot(): WorldSnapshot {
    const toRecord = <T>(map: Map<EntityId, T>): Record<EntityId, T> => {
      const obj: Record<EntityId, T> = {};
      for (const [k, v] of map.entries()) {
        obj[k] = v;
      }
      return obj;
    };

    const tagsObj: Record<EntityId, { tags: string[]; maskLow: number; maskHigh: number }> = {};
    for (const [k, v] of this.tagStore.entries()) {
      tagsObj[k] = {
        tags: Array.from(v.tags),
        maskLow: v.maskLow,
        maskHigh: v.maskHigh,
      };
    }

    return {
      version: '1.0.0',
      timestamp: this.clock(),
      entityCount: this.entityIds.size,
      components: {
        identity: toRecord(this.identityStore),
        attributes: toRecord(this.attributesStore),
        vitals: toRecord(this.vitalsStore),
        morphology: toRecord(this.morphologyStore),
        envelope: toRecord(this.envelopeStore),
        psychology: toRecord(this.psychologyStore),
        demeanor: toRecord(this.demeanorStore),
        socialMatrix: toRecord(this.socialMatrixStore),
        contents: toRecord(this.contentsStore),
        spatial: toRecord(this.spatialStore),
        behaviors: toRecord(this.behaviorsStore),
        worldCore: toRecord(this.worldCoreStore),
        tags: tagsObj,
        knowledge: toRecord(this.knowledgeStore),
      },
    };
  }

  /**
   * Resets and populates the world registry from a snapshot.
   */
  public importSnapshot(snapshot: WorldSnapshot): void {
    this.clear();

    const fromRecord = <T>(rec: Record<EntityId, T>, target: Map<EntityId, T>) => {
      if (!rec) return;
      for (const [k, v] of Object.entries(rec)) {
        target.set(k, v);
        this.entityIds.add(k);
      }
    };

    fromRecord(snapshot.components.identity, this.identityStore);
    fromRecord(snapshot.components.attributes, this.attributesStore);
    fromRecord(snapshot.components.vitals, this.vitalsStore);
    fromRecord(snapshot.components.morphology, this.morphologyStore);
    fromRecord(snapshot.components.envelope, this.envelopeStore);
    fromRecord(snapshot.components.psychology, this.psychologyStore);
    fromRecord(snapshot.components.demeanor, this.demeanorStore);
    fromRecord(snapshot.components.socialMatrix, this.socialMatrixStore);
    fromRecord(snapshot.components.contents, this.contentsStore);
    fromRecord(snapshot.components.spatial, this.spatialStore);
    fromRecord(snapshot.components.behaviors, this.behaviorsStore);
    fromRecord(snapshot.components.worldCore, this.worldCoreStore);

    if (snapshot.components.tags) {
      for (const [k, v] of Object.entries(snapshot.components.tags)) {
        this.tagStore.set(k, {
          entityId: k,
          tags: new Set(v.tags),
          maskLow: v.maskLow,
          maskHigh: v.maskHigh,
        });
        this.entityIds.add(k);
      }
    }

    if (snapshot.components.knowledge) {
      fromRecord(snapshot.components.knowledge, this.knowledgeStore);
    }
  }

  /**
   * Ingests a domain-general 5-pillar CognitiveNodeView ("UCS Lid") directly into the ECS
   * without requiring legacy VTT vitals/morphology fields.
   */
  public ingestCognitiveNode(node: CognitiveNodeView): EntityId {
    const entityId: EntityId = String(node.identity.id);
    this.createEntity(entityId);
    const now = this.clock();

    this.setComponent(entityId, 'identity', {
      entityId,
      title: node.identity.title,
      sigil: node.identity.sig,
      phylum: node.identity.phylum,
      mark: node.identity.nuid.split('-')[3] || 'FE',
      sourceType: 'cognitive_node',
      checksum: node.identity.checksum,
      createdAt: now,
      updatedAt: now,
    });

    const permMilli = Number.isFinite(node.boundary.epistemicPermMilli)
      ? Math.max(0, Math.min(1000, Math.round(node.boundary.epistemicPermMilli)))
      : 500;

    this.setComponent(entityId, 'envelope', {
      entityId,
      insulationRating: (1000 - permMilli) / 1000,
      permeabilityRating: permMilli / 1000,
      thermalConductivity: 0,
      radiationShielding: node.boundary.state === 'sealed' ? 1 : 0,
      corrosionResistance: 0,
    });

    const stats: Record<string, { key: string; base: number; modifier: number; current: number }> = {};
    for (const gauge of node.state.gauges) {
      stats[gauge.label] = {
        key: gauge.label,
        base: typeof gauge.ceiling === 'number' ? gauge.ceiling : gauge.current,
        modifier: 0,
        current: gauge.current,
      };
    }
    if (Object.keys(stats).length > 0) {
      this.setComponent(entityId, 'attributes', { entityId, stats });
    }

    for (const tag of node.identity.tags) {
      this.addTag(entityId, tag);
    }

    return entityId;
  }

  /**
   * Projects an ECS entity back into a domain-general 5-pillar CognitiveNodeView.
   */
  public exportCognitiveNode(entityId: EntityId): CognitiveNodeView | null {
    const identity = this.getComponent(entityId, 'identity');
    if (!identity) return null;

    if (identity.sourceType === 'cognitive_node') {
      const env = this.getComponent(entityId, 'envelope');
      const attrs = this.getComponent(entityId, 'attributes');
      const tagComp = this.getComponent(entityId, 'tags');
      const gauges: CognitiveNodeView['state']['gauges'] = [];
      if (attrs) {
        for (const [label, v] of Object.entries(attrs.stats)) {
          gauges.push({
            label,
            current: v.current,
            ceiling: v.base,
            saturated: v.current >= v.base,
          });
        }
      }
      const permMilli = env ? Math.max(0, Math.min(1000, Math.round(env.permeabilityRating * 1000))) : 500;
      const boundaryState = permMilli === 0 ? 'sealed' : 'open';
      return {
        identity: {
          nuid: entityId,
          id: entityId,
          title: identity.title,
          sig: identity.sigil,
          phylum: identity.phylum,
          tags: tagComp ? Array.from(tagComp.tags) : [],
          authority: 'derived',
          provenance: 'world_registry',
          checksum: identity.checksum,
        },
        state: {
          facts: {},
          gauges,
          unresolvedTbd: [],
          openTasks: [],
        },
        boundary: {
          state: boundaryState,
          epistemicPermMilli: permMilli,
          causalPermMilli: permMilli,
          kineticPermMilli: permMilli,
          physicalPermMilli: permMilli,
          clearance: boundaryState === 'sealed' ? 'hidden' : 'public',
          shadowGated: false,
          summaryDigest: identity.title,
          rolledUpTbdCount: 0,
          rolledUpRiskMilli: 0,
        },
        topology: {
          parentsByAxis: {},
          childrenByAxis: {},
          lateralEdges: [],
          closedRefs: [],
          transcludedRefs: [],
          adjacentNodes: [],
        },
        kinetics: {
          activeRspTraces: [],
          influence: { tbdUncertaintyMilli: 0, causalRiskMilli: 0, salienceMilli: 0 },
          epistemicStatus: 'inferred',
        },
        facets: {},
      };
    }

    const legacyUcs = this.exportUniversalContainer(entityId);
    return legacyUcs ? fromLegacyUniversalContainer(legacyUcs) : null;
  }

  /**
   * Purges all entities and components.
   */
  public clear(): void {
    this.entityIds.clear();
    this.identityStore.clear();
    this.attributesStore.clear();
    this.vitalsStore.clear();
    this.morphologyStore.clear();
    this.envelopeStore.clear();
    this.psychologyStore.clear();
    this.demeanorStore.clear();
    this.socialMatrixStore.clear();
    this.contentsStore.clear();
    this.spatialStore.clear();
    this.behaviorsStore.clear();
    this.worldCoreStore.clear();
    this.tagStore.clear();
    this.knowledgeStore.clear();
  }
}
