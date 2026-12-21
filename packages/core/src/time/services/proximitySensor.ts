// @target: /packages/core/src/time/services/proximitySensor.ts [new file] | @lang: typescript | @theory: Computational Geometry
// @intent: Evaluate 2D raycasting Line-of-Sight, cover, radial proximity clearance, and hazard exposure for ECS entities.

import type { UniversalContainer } from '../../ucs/schemas';
import type { EvaluationContext } from '../../tags/behavioralTags';
import { GRID_CELL_SIZE } from '../types';
import type { WorldRegistry } from '../worldRegistry';

export interface Point2D {
  x: number;
  y: number;
}

export interface Vector2D {
  x: number;
  y: number;
}

export interface Segment2D {
  p1: Point2D;
  p2: Point2D;
}

export interface AABB2D {
  min: Point2D;
  max: Point2D;
}

export interface CircleObstacle2D {
  center: Point2D;
  radius: number;
}

export interface Ray2D {
  origin: Point2D;
  direction: Vector2D;
  maxDistance: number;
}

export type ObstacleType = 'wall' | 'obstacle' | 'pillar' | 'barricade' | 'hazard' | 'door';
export type CoverLevel = 'none' | 'half' | 'full';

export interface EnvironmentalObstacle {
  id: string;
  label?: string;
  type: ObstacleType;
  segments?: Segment2D[];
  bounds?: AABB2D;
  circle?: CircleObstacle2D;
  blocksMovement: boolean;
  occludesSight: boolean;
  cover: CoverLevel;
  isHazard?: boolean;
  hazardType?: string;
  hazardDamage?: number;
  hazardRadius?: number;
  tags?: string[];
}

export interface RayHit {
  point: Point2D;
  distance: number;
  normal: Vector2D;
  fractionMilli: number;
  obstacle: EnvironmentalObstacle;
  segmentIndex?: number;
}

export interface LineOfSightResult {
  hasLineOfSight: boolean;
  distance: number;
  unobstructedDistance: number;
  cover: CoverLevel;
  closestHit: RayHit | null;
  occludingObstacle: EnvironmentalObstacle | null;
  interveningObstacles: EnvironmentalObstacle[];
}

export interface RadialClearance {
  bearingName: string;
  angleRad: number;
  angleDeg: number;
  distance: number;
  hitPoint: Point2D | null;
  obstacle: EnvironmentalObstacle | null;
}

export interface CardinalClearanceMap {
  north: number;
  northEast: number;
  east: number;
  southEast: number;
  south: number;
  southWest: number;
  west: number;
  northWest: number;
}

export interface RadialProximityResult {
  sweep: RadialClearance[];
  nearestObstacleDistance: number;
  nearestObstacleBearing: string;
  nearestObstacle: EnvironmentalObstacle | null;
  cardinalClearance: CardinalClearanceMap;
  isConfined: boolean;
  openEscapeBearings: string[];
}

export interface HazardExposureResult {
  inHazard: boolean;
  nearestHazardDistance: number;
  activeHazards: EnvironmentalObstacle[];
  primaryHazardType?: string;
  hazardDamageEstimate: number;
}

export function vecDistanceSq(a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return dx * dx + dy * dy;
}

export function vecDistance(a: Point2D, b: Point2D): number {
  return Math.sqrt(vecDistanceSq(a, b));
}

export function vecNormalize(v: Vector2D): Vector2D {
  const len = Math.sqrt(v.x * v.x + v.y * v.y);
  if (len < 1e-9) return { x: 0, y: 0 };
  return { x: v.x / len, y: v.y / len };
}

export function vecDot(a: Vector2D, b: Vector2D): number {
  return a.x * b.x + a.y * b.y;
}

export function vecCross(a: Vector2D, b: Vector2D): number {
  return a.x * b.y - a.y * b.x;
}

export function intersectRaySegment(ray: Ray2D, seg: Segment2D): { distance: number; point: Point2D; normal: Vector2D } | null {
  const v1 = { x: ray.origin.x - seg.p1.x, y: ray.origin.y - seg.p1.y };
  const v2 = { x: seg.p2.x - seg.p1.x, y: seg.p2.y - seg.p1.y };
  const v3 = { x: -ray.direction.y, y: ray.direction.x };

  const dot = vecDot(v2, v3);
  if (Math.abs(dot) < 1e-9) {
    return null;
  }

  const t1 = vecCross(v2, v1) / dot;
  const t2 = vecDot(v1, v3) / dot;

  if (t1 >= 1e-5 && t1 <= ray.maxDistance && t2 >= 0 && t2 <= 1) {
    const hitPoint = {
      x: ray.origin.x + t1 * ray.direction.x,
      y: ray.origin.y + t1 * ray.direction.y,
    };

    const segLen = Math.sqrt(v2.x * v2.x + v2.y * v2.y);
    let normal = segLen > 1e-9 ? { x: -v2.y / segLen, y: v2.x / segLen } : { x: 0, y: 1 };
    if (vecDot(normal, ray.direction) > 0) {
      normal = { x: -normal.x, y: -normal.y };
    }

    return { distance: t1, point: hitPoint, normal };
  }

  return null;
}

export function intersectRayAABB(ray: Ray2D, box: AABB2D): { distance: number; point: Point2D; normal: Vector2D } | null {
  let tMin = 0;
  let tMax = ray.maxDistance;
  let normal: Vector2D = { x: 0, y: 0 };

  if (Math.abs(ray.direction.x) < 1e-9) {
    if (ray.origin.x < box.min.x || ray.origin.x > box.max.x) return null;
  } else {
    const invD = 1.0 / ray.direction.x;
    let t1 = (box.min.x - ray.origin.x) * invD;
    let t2 = (box.max.x - ray.origin.x) * invD;
    let n1: Vector2D = { x: -1, y: 0 };
    if (t1 > t2) {
      const tmp = t1; t1 = t2; t2 = tmp;
      n1 = { x: 1, y: 0 };
    }
    if (t1 > tMin) {
      tMin = t1;
      normal = n1;
    }
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(ray.direction.y) < 1e-9) {
    if (ray.origin.y < box.min.y || ray.origin.y > box.max.y) return null;
  } else {
    const invD = 1.0 / ray.direction.y;
    let t1 = (box.min.y - ray.origin.y) * invD;
    let t2 = (box.max.y - ray.origin.y) * invD;
    let n1: Vector2D = { x: 0, y: -1 };
    if (t1 > t2) {
      const tmp = t1; t1 = t2; t2 = tmp;
      n1 = { x: 0, y: 1 };
    }
    if (t1 > tMin) {
      tMin = t1;
      normal = n1;
    }
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (tMin >= 1e-5 && tMin <= ray.maxDistance) {
    return {
      distance: tMin,
      point: {
        x: ray.origin.x + tMin * ray.direction.x,
        y: ray.origin.y + tMin * ray.direction.y,
      },
      normal,
    };
  }

  return null;
}

export function intersectRayCircle(ray: Ray2D, circle: CircleObstacle2D): { distance: number; point: Point2D; normal: Vector2D } | null {
  const dx = circle.center.x - ray.origin.x;
  const dy = circle.center.y - ray.origin.y;
  const tca = dx * ray.direction.x + dy * ray.direction.y;
  const d2 = dx * dx + dy * dy - tca * tca;
  const r2 = circle.radius * circle.radius;

  if (d2 > r2) return null;

  const thc = Math.sqrt(r2 - d2);
  let t0 = tca - thc;
  let t1 = tca + thc;

  if (t0 > t1) {
    const tmp = t0; t0 = t1; t1 = tmp;
  }

  if (t0 < 1e-5) {
    t0 = t1;
    if (t0 < 1e-5) return null;
  }

  if (t0 <= ray.maxDistance) {
    const hitPoint = {
      x: ray.origin.x + t0 * ray.direction.x,
      y: ray.origin.y + t0 * ray.direction.y,
    };
    const norm = vecNormalize({
      x: hitPoint.x - circle.center.x,
      y: hitPoint.y - circle.center.y,
    });
    return { distance: t0, point: hitPoint, normal: norm };
  }

  return null;
}

export function castRay(
  ray: Ray2D,
  obstacles: readonly EnvironmentalObstacle[],
  filter?: (obs: EnvironmentalObstacle) => boolean,
): RayHit | null {
  let closestHit: RayHit | null = null;
  let minDistance = ray.maxDistance;

  for (const obs of obstacles) {
    if (filter && !filter(obs)) continue;

    if (obs.segments && obs.segments.length > 0) {
      for (let sIdx = 0; sIdx < obs.segments.length; sIdx++) {
        const seg = obs.segments[sIdx];
        const hit = intersectRaySegment(ray, seg);
        if (hit && hit.distance < minDistance) {
          minDistance = hit.distance;
          closestHit = {
            point: hit.point,
            distance: hit.distance,
            normal: hit.normal,
            fractionMilli: Math.max(0, Math.min(1000, Math.round((hit.distance / Math.max(1e-9, ray.maxDistance)) * 1000))),
            obstacle: obs,
            segmentIndex: sIdx,
          };
        }
      }
    }

    if (obs.bounds) {
      const hit = intersectRayAABB(ray, obs.bounds);
      if (hit && hit.distance < minDistance) {
        minDistance = hit.distance;
        closestHit = {
          point: hit.point,
          distance: hit.distance,
          normal: hit.normal,
          fractionMilli: Math.max(0, Math.min(1000, Math.round((hit.distance / Math.max(1e-9, ray.maxDistance)) * 1000))),
          obstacle: obs,
        };
      }
    }

    if (obs.circle) {
      const hit = intersectRayCircle(ray, obs.circle);
      if (hit && hit.distance < minDistance) {
        minDistance = hit.distance;
        closestHit = {
          point: hit.point,
          distance: hit.distance,
          normal: hit.normal,
          fractionMilli: Math.max(0, Math.min(1000, Math.round((hit.distance / Math.max(1e-9, ray.maxDistance)) * 1000))),
          obstacle: obs,
        };
      }
    }
  }

  return closestHit;
}

export function checkLineOfSight(
  origin: Point2D,
  target: Point2D,
  obstacles: readonly EnvironmentalObstacle[],
  options?: { maxDistance?: number; ignoreIds?: string[] },
): LineOfSightResult {
  const dist = vecDistance(origin, target);
  const maxRange = options?.maxDistance ?? (100 * GRID_CELL_SIZE);

  if (dist < 1e-5) {
    return {
      hasLineOfSight: true,
      distance: 0,
      unobstructedDistance: 0,
      cover: 'none',
      closestHit: null,
      occludingObstacle: null,
      interveningObstacles: [],
    };
  }

  const direction = {
    x: (target.x - origin.x) / dist,
    y: (target.y - origin.y) / dist,
  };

  const ray: Ray2D = {
    origin,
    direction,
    maxDistance: Math.min(dist, maxRange),
  };

  const filteredObstacles = obstacles.filter((obs) => !options?.ignoreIds?.includes(obs.id));
  const intervening: EnvironmentalObstacle[] = [];
  let blockedSight = false;
  let cover: CoverLevel = 'none';
  let occluder: EnvironmentalObstacle | null = null;
  let firstHit: RayHit | null = null;

  for (const obs of filteredObstacles) {
    let hitDistance: number | null = null;

    if (obs.segments && obs.segments.length > 0) {
      for (const seg of obs.segments) {
        const h = intersectRaySegment(ray, seg);
        if (h && h.distance < dist - 1e-4) {
          hitDistance = h.distance;
          if (!firstHit || h.distance < firstHit.distance) {
            firstHit = {
              point: h.point,
              distance: h.distance,
              normal: h.normal,
              fractionMilli: Math.max(0, Math.min(1000, Math.round((h.distance / Math.max(1e-9, dist)) * 1000))),
              obstacle: obs,
            };
          }
        }
      }
    }

    if (obs.bounds) {
      const h = intersectRayAABB(ray, obs.bounds);
      if (h && h.distance < dist - 1e-4) {
        hitDistance = h.distance;
        if (!firstHit || h.distance < firstHit.distance) {
          firstHit = {
            point: h.point,
            distance: h.distance,
            normal: h.normal,
            fractionMilli: Math.max(0, Math.min(1000, Math.round((h.distance / Math.max(1e-9, dist)) * 1000))),
            obstacle: obs,
          };
        }
      }
    }

    if (obs.circle) {
      const h = intersectRayCircle(ray, obs.circle);
      if (h && h.distance < dist - 1e-4) {
        hitDistance = h.distance;
        if (!firstHit || h.distance < firstHit.distance) {
          firstHit = {
            point: h.point,
            distance: h.distance,
            normal: h.normal,
            fractionMilli: Math.max(0, Math.min(1000, Math.round((h.distance / Math.max(1e-9, dist)) * 1000))),
            obstacle: obs,
          };
        }
      }
    }

    if (hitDistance !== null) {
      intervening.push(obs);
      if (obs.occludesSight) {
        blockedSight = true;
        cover = 'full';
        if (!occluder) occluder = obs;
      } else if (obs.cover === 'half' && cover !== 'full') {
        cover = 'half';
      }
    }
  }

  const hasLineOfSight = !blockedSight && dist <= maxRange;
  const unobstructedDistance = firstHit ? firstHit.distance : dist;

  return {
    hasLineOfSight,
    distance: dist,
    unobstructedDistance,
    cover,
    closestHit: firstHit,
    occludingObstacle: occluder,
    interveningObstacles: intervening,
  };
}

const CARDINAL_BEARINGS = [
  { name: 'north', angleDeg: 0, rad: 0 },
  { name: 'northEast', angleDeg: 45, rad: Math.PI / 4 },
  { name: 'east', angleDeg: 90, rad: Math.PI / 2 },
  { name: 'southEast', angleDeg: 135, rad: (3 * Math.PI) / 4 },
  { name: 'south', angleDeg: 180, rad: Math.PI },
  { name: 'southWest', angleDeg: 225, rad: (5 * Math.PI) / 4 },
  { name: 'west', angleDeg: 270, rad: (3 * Math.PI) / 2 },
  { name: 'northWest', angleDeg: 315, rad: (7 * Math.PI) / 4 },
] as const;

export function sweepRadialProximity(
  origin: Point2D,
  obstacles: readonly EnvironmentalObstacle[],
  options?: {
    numRays?: number;
    maxRange?: number;
    ignoreIds?: string[];
    confinedThreshold?: number;
  },
): RadialProximityResult {
  const numRays = options?.numRays ?? 8;
  const maxRange = options?.maxRange ?? (20 * GRID_CELL_SIZE);
  const confinedThreshold = options?.confinedThreshold ?? (2.5 * GRID_CELL_SIZE);
  const filtered = obstacles.filter((o) => !options?.ignoreIds?.includes(o.id) && o.blocksMovement);

  const sweep: RadialClearance[] = [];
  let nearestObstacleDistance = maxRange;
  let nearestObstacleBearing = 'north';
  let nearestObstacle: EnvironmentalObstacle | null = null;

  const cardinalClearance: CardinalClearanceMap = {
    north: maxRange,
    northEast: maxRange,
    east: maxRange,
    southEast: maxRange,
    south: maxRange,
    southWest: maxRange,
    west: maxRange,
    northWest: maxRange,
  };

  const openEscapeBearings: string[] = [];

  for (let i = 0; i < numRays; i++) {
    const angleRad = (i * 2 * Math.PI) / numRays;
    const angleDeg = Math.round((angleRad * 180) / Math.PI);
    const direction: Vector2D = {
      x: Math.sin(angleRad),
      y: -Math.cos(angleRad),
    };

    const ray: Ray2D = {
      origin,
      direction,
      maxDistance: maxRange,
    };

    const hit = castRay(ray, filtered, (o) => o.blocksMovement);
    const distance = hit ? hit.distance : maxRange;

    let bearingName = `bearing_${angleDeg}`;
    const matchedCardinal = CARDINAL_BEARINGS.find((c) => Math.abs(c.angleDeg - angleDeg) < 1e-3);
    if (matchedCardinal) {
      bearingName = matchedCardinal.name;
      cardinalClearance[matchedCardinal.name] = distance;
    }

    if (distance < nearestObstacleDistance) {
      nearestObstacleDistance = distance;
      nearestObstacleBearing = bearingName;
      nearestObstacle = hit ? hit.obstacle : null;
    }

    if (distance >= confinedThreshold * 1.5) {
      openEscapeBearings.push(bearingName);
    }

    sweep.push({
      bearingName,
      angleRad,
      angleDeg,
      distance,
      hitPoint: hit ? hit.point : null,
      obstacle: hit ? hit.obstacle : null,
    });
  }

  const isConfined =
    cardinalClearance.north + cardinalClearance.south < confinedThreshold * 2 ||
    cardinalClearance.east + cardinalClearance.west < confinedThreshold * 2;

  return {
    sweep,
    nearestObstacleDistance,
    nearestObstacleBearing,
    nearestObstacle,
    cardinalClearance,
    isConfined,
    openEscapeBearings,
  };
}

export function checkHazardExposure(
  origin: Point2D,
  obstacles: readonly EnvironmentalObstacle[],
): HazardExposureResult {
  const hazards = obstacles.filter((o) => o.isHazard);
  let inHazard = false;
  let nearestHazardDistance = 999;
  let primaryHazardType: string | undefined;
  let totalDamage = 0;
  const activeHazards: EnvironmentalObstacle[] = [];

  for (const h of hazards) {
    let d = 999;

    if (h.circle) {
      const centerDist = vecDistance(origin, h.circle.center);
      d = Math.max(0, centerDist - h.circle.radius);
      if (centerDist <= h.circle.radius) {
        inHazard = true;
        activeHazards.push(h);
        totalDamage += h.hazardDamage ?? 10;
        primaryHazardType = primaryHazardType || h.hazardType || 'hazard';
      }
    } else if (h.bounds) {
      const inside =
        origin.x >= h.bounds.min.x &&
        origin.x <= h.bounds.max.x &&
        origin.y >= h.bounds.min.y &&
        origin.y <= h.bounds.max.y;
      if (inside) {
        d = 0;
        inHazard = true;
        activeHazards.push(h);
        totalDamage += h.hazardDamage ?? 10;
        primaryHazardType = primaryHazardType || h.hazardType || 'hazard';
      } else {
        const dx = Math.max(h.bounds.min.x - origin.x, 0, origin.x - h.bounds.max.x);
        const dy = Math.max(h.bounds.min.y - origin.y, 0, origin.y - h.bounds.max.y);
        d = Math.sqrt(dx * dx + dy * dy);
      }
    }

    if (d < nearestHazardDistance) {
      nearestHazardDistance = d;
      if (!primaryHazardType) primaryHazardType = h.hazardType;
    }
  }

  return {
    inHazard,
    nearestHazardDistance,
    activeHazards,
    primaryHazardType,
    hazardDamageEstimate: totalDamage,
  };
}

export function extractObstaclesFromContainers(
  containers: readonly UniversalContainer[],
): EnvironmentalObstacle[] {
  const obstacles: EnvironmentalObstacle[] = [];

  for (const c of containers) {
    const tags = c.identity?.tags?.map((t) => t.toLowerCase()) || [];
    const isWall = tags.some((t) => t.includes('wall') || t.includes('stone_wall'));
    const isObstacle = tags.some((t) => t.includes('obstacle') || t.includes('crate') || t.includes('rock'));
    const isPillar = tags.some((t) => t.includes('pillar') || t.includes('column'));
    const isBarricade = tags.some((t) => t.includes('barricade') || t.includes('low_wall') || t.includes('cover:half'));
    const isHazard = tags.some((t) => t.includes('hazard') || t.includes('fire') || t.includes('lava') || t.includes('acid') || t.includes('poison'));

    if (!isWall && !isObstacle && !isPillar && !isBarricade && !isHazard) {
      continue;
    }

    const pos = c.spatial?.localCoordinates || { x: 0, y: 0 };
    const radius = isPillar ? 0.6 : isHazard ? 1.5 : 0.5;

    let obsType: ObstacleType = 'obstacle';
    if (isWall) obsType = 'wall';
    else if (isPillar) obsType = 'pillar';
    else if (isBarricade) obsType = 'barricade';
    else if (isHazard) obsType = 'hazard';

    const cover: CoverLevel = isBarricade ? 'half' : isHazard ? 'none' : 'full';
    const occludesSight = isWall || isPillar || (isObstacle && !isBarricade);
    const blocksMovement = !isHazard;

    let hazardType: string | undefined;
    if (isHazard) {
      if (tags.some((t) => t.includes('fire') || t.includes('lava'))) hazardType = 'fire';
      else if (tags.some((t) => t.includes('acid'))) hazardType = 'acid';
      else if (tags.some((t) => t.includes('poison'))) hazardType = 'poison';
      else hazardType = 'hazard';
    }

    const entityId = String(c.identity?.id ?? c.identity?.nuid ?? 'obstacle');
    const entityTitle = c.identity?.title || `Obstacle-${entityId}`;

    obstacles.push({
      id: entityId,
      label: entityTitle,
      type: obsType,
      bounds: {
        min: { x: pos.x - radius, y: pos.y - radius },
        max: { x: pos.x + radius, y: pos.y + radius },
      },
      circle: isPillar || isHazard ? { center: { x: pos.x, y: pos.y }, radius } : undefined,
      blocksMovement,
      occludesSight,
      cover,
      isHazard,
      hazardType,
      hazardDamage: isHazard ? 15 : 0,
      tags,
    });
  }

  return obstacles;
}

export function synthesizeBrainSensoryContext(
  entityPos: Point2D,
  targetPos: Point2D | null,
  obstacles: readonly EnvironmentalObstacle[],
  baseContext?: Partial<EvaluationContext>,
): EvaluationContext {
  let losResult: LineOfSightResult | null = null;
  let targetDistance = baseContext?.distance ?? (targetPos ? vecDistance(entityPos, targetPos) : undefined);

  if (targetPos) {
    losResult = checkLineOfSight(entityPos, targetPos, obstacles);
    targetDistance = losResult.distance;
  }

  const radialResult = sweepRadialProximity(entityPos, obstacles);
  const hazardResult = checkHazardExposure(entityPos, obstacles);

  return {
    ...baseContext,
    healthPct: baseContext?.healthPct ?? 1.0,
    distance: targetDistance !== undefined ? targetDistance / GRID_CELL_SIZE : undefined,
    threatLevel: baseContext?.threatLevel ?? 0,
    hasLineOfSight: losResult ? losResult.hasLineOfSight : true,
    coverLevel: losResult ? losResult.cover : 'none',
    nearestWallDistance: radialResult.nearestObstacleDistance / GRID_CELL_SIZE,
    inHazard: hazardResult.inHazard,
    hazardType: hazardResult.primaryHazardType,
    hazardDistance: hazardResult.nearestHazardDistance / GRID_CELL_SIZE,
    clearanceNorth: radialResult.cardinalClearance.north / GRID_CELL_SIZE,
    clearanceSouth: radialResult.cardinalClearance.south / GRID_CELL_SIZE,
    clearanceEast: radialResult.cardinalClearance.east / GRID_CELL_SIZE,
    clearanceWest: radialResult.cardinalClearance.west / GRID_CELL_SIZE,
    isConfined: radialResult.isConfined,
  };
}

export function extractObstaclesFromRegistry(registry: WorldRegistry): EnvironmentalObstacle[] {
  const obstacles: EnvironmentalObstacle[] = [];

  for (const entityId of registry.getAllEntities()) {
    const tagsComp = registry.getComponent(entityId, 'tags');
    const tags = tagsComp ? Array.from(tagsComp.tags) : [];

    const isWall = tags.some((t) => t.includes('wall') || t.includes('stone_wall'));
    const isObstacle = tags.some((t) => t.includes('obstacle') || t.includes('crate') || t.includes('rock'));
    const isPillar = tags.some((t) => t.includes('pillar') || t.includes('column'));
    const isBarricade = tags.some((t) => t.includes('barricade') || t.includes('low_wall') || t.includes('cover:half'));
    const isHazard = tags.some((t) => t.includes('hazard') || t.includes('fire') || t.includes('lava') || t.includes('acid') || t.includes('poison'));

    if (!isWall && !isObstacle && !isPillar && !isBarricade && !isHazard) {
      continue;
    }

    const spatial = registry.getComponent(entityId, 'spatial');
    const pos = spatial ? { x: spatial.posX, y: spatial.posY } : { x: 0, y: 0 };
    const radius = isPillar ? 0.6 : isHazard ? 1.5 : 0.5;

    let obsType: ObstacleType = 'obstacle';
    if (isWall) obsType = 'wall';
    else if (isPillar) obsType = 'pillar';
    else if (isBarricade) obsType = 'barricade';
    else if (isHazard) obsType = 'hazard';

    const cover: CoverLevel = isBarricade ? 'half' : isHazard ? 'none' : 'full';
    const occludesSight = isWall || isPillar || (isObstacle && !isBarricade);
    const blocksMovement = !isHazard;

    let hazardType: string | undefined;
    if (isHazard) {
      if (tags.some((t) => t.includes('fire') || t.includes('lava'))) hazardType = 'fire';
      else if (tags.some((t) => t.includes('acid'))) hazardType = 'acid';
      else if (tags.some((t) => t.includes('poison'))) hazardType = 'poison';
      else hazardType = 'hazard';
    }

    const identity = registry.getComponent(entityId, 'identity');
    const entityTitle = identity?.title || `Obstacle-${entityId}`;
    const scaledRadius = radius * 40;

    obstacles.push({
      id: entityId,
      label: entityTitle,
      type: obsType,
      bounds: {
        min: { x: pos.x - scaledRadius, y: pos.y - scaledRadius },
        max: { x: pos.x + scaledRadius, y: pos.y + scaledRadius },
      },
      circle: isPillar || isHazard ? { center: { x: pos.x, y: pos.y }, radius: scaledRadius } : undefined,
      blocksMovement,
      occludesSight,
      cover,
      isHazard,
      hazardType,
      hazardDamage: isHazard ? 15 : 0,
      tags,
    });
  }

  return obstacles;
}
