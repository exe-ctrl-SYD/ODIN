// @target: /packages/core/src/tags/behavioralTags.ts [new file] | @lang: typescript | @theory: Data-Oriented Design (DOD) & ECS Architecture
// @intent: Parse and evaluate behavioral tag logic snippets and AI utility modifiers behind a settings port with zero browser storage dependencies.

import { evaluateCondition, type ExecutionContext } from '../lorescript/loreScriptCondition';

export interface LogicCondition {
  param:
    | 'health'
    | 'distance'
    | 'threat'
    | 'wall_dist'
    | 'wall_distance'
    | 'has_los'
    | 'los'
    | 'in_hazard'
    | 'hazard_dist'
    | 'confined';
  op: '<' | '<=' | '>' | '>=' | '==' | '!=';
  value: number;
}

export interface LogicRule {
  raw: string;
  condition?: LogicCondition;
  loreScriptCondition?: string;
  modifiers: Record<string, number>;
  description?: string;
}

export interface ParsedLogicSnippet {
  baseModifiers: Record<string, number>;
  rules: LogicRule[];
  errors: string[];
}

export interface BehavioralTag {
  id?: number | string;
  name: string;
  label: string;
  category: 'combat' | 'psychology' | 'biology' | 'tactical' | 'social' | 'custom';
  color: string;
  description: string;
  logicSnippet: string;
  aiModifiers: Record<string, number>;
  parsed?: ParsedLogicSnippet;
}

export interface EvaluationContext {
  healthPct?: number;
  distance?: number;
  threatLevel?: number;
  tacticalInfluence?: number;
  hasLineOfSight?: boolean;
  coverLevel?: 'none' | 'half' | 'full';
  nearestWallDistance?: number;
  inHazard?: boolean;
  hazardType?: string;
  hazardDistance?: number;
  clearanceNorth?: number;
  clearanceSouth?: number;
  clearanceEast?: number;
  clearanceWest?: number;
  isConfined?: boolean;
  [key: string]: unknown;
}

export interface TagModifierContribution {
  tagName: string;
  actionId: string;
  value: number;
  reason?: string;
}

export const BEHAVIORAL_ACTIONS = [
  { id: '@ACT:attack_melee', name: 'Melee Strike', category: 'offensive', defaultBase: 40 },
  { id: '@ACT:attack_ranged', name: 'Ranged Volley', category: 'offensive', defaultBase: 35 },
  { id: '@ACT:flee', name: 'Tactical Retreat / Flee', category: 'survival', defaultBase: 20 },
  { id: '@ACT:seek_healing', name: 'Seek Healing / First Aid', category: 'survival', defaultBase: 25 },
  { id: '@ACT:sleep', name: 'Rest / Sleep', category: 'utility', defaultBase: 10 },
  { id: '@ACT:barter', name: 'Negotiate / Barter', category: 'social', defaultBase: 15 },
  { id: '@ACT:gather_sources', name: 'Gather Sources', category: 'knowledge', defaultBase: 30 },
  { id: '@ACT:verify_citation', name: 'Verify Citation', category: 'knowledge', defaultBase: 32 },
  { id: '@ACT:diagnose_fault', name: 'Diagnose Fault', category: 'engineering', defaultBase: 30 },
  { id: '@ACT:patch_component', name: 'Patch Component', category: 'engineering', defaultBase: 25 },
  { id: '@ACT:inspect_material', name: 'Inspect Material', category: 'crafting', defaultBase: 20 },
  { id: '@ACT:repair_equipment', name: 'Repair Equipment', category: 'crafting', defaultBase: 22 },
  { id: '@ACT:patrol_perimeter', name: 'Patrol Perimeter', category: 'tactical', defaultBase: 25 },
  { id: '@ACT:kite_and_reposition', name: 'Kite & Reposition', category: 'tactical', defaultBase: 28 },
  { id: '@ACT:audit_boundaries', name: 'Audit Boundaries', category: 'security', defaultBase: 24 },
] as const;

function parseEffectsString(rawEffects: string): Record<string, number> {
  const ruleModifiers: Record<string, number> = {};
  const cleaned = rawEffects.replace(/^\[/, '').replace(/\]$/, '');
  const effectParts = cleaned
    .split(/[,&]+/)
    .map((e) => e.trim())
    .filter(Boolean);

  for (const effect of effectParts) {
    const effMatch = effect.match(
      /(@ACT:[a-zA-Z0-9_]+|\$[a-zA-Z0-9_:]+|[a-zA-Z0-9_]+)\s*(\+=|-=|=|\+|-)?\s*(-?[0-9.]+)/i,
    );
    if (effMatch) {
      let [, actName, opSign, numStr] = effMatch;
      actName = actName.replace(/^\$/, '');
      if (!actName.startsWith('@ACT:')) {
        actName = `@ACT:${actName.replace(/^ACT:/i, '').toLowerCase()}`;
      }
      let delta = parseFloat(numStr);
      if (opSign === '-=' || (opSign === '-' && delta > 0)) {
        delta = -delta;
      }
      ruleModifiers[actName] = delta;
    }
  }
  return ruleModifiers;
}

export function parseLogicSnippet(snippetText: string): ParsedLogicSnippet {
  const baseModifiers: Record<string, number> = {};
  const rules: LogicRule[] = [];
  const errors: string[] = [];

  if (!snippetText || typeof snippetText !== 'string') {
    return { baseModifiers, rules, errors };
  }

  const lines = snippetText
    .split(/[\n;]+/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    if (line.startsWith('//') || line.startsWith('#')) {
      continue;
    }

    const loreScriptCondMatch = line.match(/^\?\s*\[([^\]]+)\]\s*->\s*(.+)$/i);
    if (loreScriptCondMatch) {
      const rawCondition = loreScriptCondMatch[1].trim();
      const rawEffects = loreScriptCondMatch[2].trim();
      const ruleModifiers = parseEffectsString(rawEffects);

      if (Object.keys(ruleModifiers).length === 0) {
        errors.push(`No valid action modifiers found in effects: "${rawEffects}"`);
        continue;
      }

      const normalizedCond = rawCondition
        .replace(/==/g, '=')
        .replace(/([0-9.]+)%/g, (_, n) => String(parseFloat(n) / 100));

      const simpleMatch = normalizedCond.match(
        /^%?([a-zA-Z_]+)%?\s*(<=|>=|==|!=|<|>|=)\s*([0-9.]+)$/i,
      );
      let condition: LogicCondition | undefined;
      if (simpleMatch) {
        const [, rawParam, rawOp, valStr] = simpleMatch;
        const pLower = rawParam.toLowerCase();
        let param: LogicCondition['param'] | null = null;
        if (pLower === 'dist' || pLower === 'distance' || pLower === 'range') param = 'distance';
        else if (pLower === 'threat' || pLower === 'danger') param = 'threat';
        else if (pLower === 'hp' || pLower === 'health') param = 'health';
        else if (pLower === 'wall_dist' || pLower === 'wall_distance') param = 'wall_dist';
        else if (pLower === 'has_los' || pLower === 'los') param = 'has_los';
        else if (pLower === 'in_hazard' || pLower === 'hazard') param = 'in_hazard';
        else if (pLower === 'hazard_dist' || pLower === 'hazard_distance') param = 'hazard_dist';
        else if (pLower === 'confined' || pLower === 'is_confined') param = 'confined';

        if (param) {
          condition = {
            param,
            op: (rawOp === '=' ? '==' : rawOp) as LogicCondition['op'],
            value: parseFloat(valStr),
          };
        }
      }

      rules.push({
        raw: line,
        loreScriptCondition: normalizedCond,
        condition,
        modifiers: ruleModifiers,
        description: `LoreScript ?[${rawCondition}]`,
      });
      continue;
    }

    const formulaMatch = line.match(/^\$([a-zA-Z0-9_:]+)\s*=\s*\{\s*([+-]?[0-9.]+)\s*\}$/i);
    if (formulaMatch) {
      let [, actName, numStr] = formulaMatch;
      actName = actName.replace(/^\$/, '');
      if (!actName.startsWith('@ACT:')) {
        actName = `@ACT:${actName.replace(/^ACT:/i, '').toLowerCase()}`;
      }
      const val = parseFloat(numStr);
      baseModifiers[actName] = (baseModifiers[actName] ?? 0) + val;
      continue;
    }

    const conditionalMatch = line.match(
      /^(?:IF|WHEN)\s+([a-zA-Z_]+)\s*(<=|>=|==|!=|<|>)\s*([0-9.]+)(?:%?)\s*(?:THEN|->)\s*(.+)$/i,
    );
    if (conditionalMatch) {
      const [, rawParam, op, rawVal, rawEffects] = conditionalMatch;
      const paramLower = rawParam.toLowerCase();
      let param: 'health' | 'distance' | 'threat' = 'health';
      if (paramLower === 'dist' || paramLower === 'distance' || paramLower === 'range') {
        param = 'distance';
      } else if (paramLower === 'threat' || paramLower === 'danger') {
        param = 'threat';
      } else if (paramLower === 'hp' || paramLower === 'health') {
        param = 'health';
      } else {
        errors.push(`Unrecognized parameter '${rawParam}' in line: "${line}"`);
        continue;
      }

      let value = parseFloat(rawVal);
      if (param === 'health' && value > 1) {
        value = value / 100;
      }

      const ruleModifiers = parseEffectsString(rawEffects);

      rules.push({
        raw: line,
        loreScriptCondition: `%${param}% ${op} ${value}`,
        condition: {
          param,
          op: op as LogicCondition['op'],
          value,
        },
        modifiers: ruleModifiers,
        description: `Trigger when ${param} ${op} ${value}`,
      });
      continue;
    }

    const directMatch = line.match(
      /^(@ACT:[a-zA-Z0-9_]+|[a-zA-Z0-9_]+)\s*(\+=|-=|=|\+|-)?\s*(-?[0-9.]+)/i,
    );
    if (directMatch) {
      let [, actName, opSign, numStr] = directMatch;
      if (!actName.startsWith('@ACT:')) {
        actName = `@ACT:${actName.toLowerCase()}`;
      }
      let delta = parseFloat(numStr);
      if (opSign === '-=' || (opSign === '-' && delta > 0)) {
        delta = -delta;
      }
      baseModifiers[actName] = (baseModifiers[actName] ?? 0) + delta;
      continue;
    }

    if (!line.startsWith('//') && line.length > 2) {
      errors.push(`Could not parse statement: "${line}"`);
    }
  }

  return { baseModifiers, rules, errors };
}

function testCondition(condition: LogicCondition, ctx: EvaluationContext): boolean {
  let actualValue: number | undefined;

  switch (condition.param) {
    case 'health':
      actualValue = ctx.healthPct !== undefined ? ctx.healthPct : 1.0;
      break;
    case 'distance':
      actualValue = ctx.distance;
      break;
    case 'threat':
      actualValue = ctx.threatLevel !== undefined ? ctx.threatLevel : 0;
      break;
    case 'wall_dist':
    case 'wall_distance':
      actualValue = ctx.nearestWallDistance !== undefined ? ctx.nearestWallDistance : 999;
      break;
    case 'has_los':
    case 'los':
      actualValue = ctx.hasLineOfSight !== undefined ? (ctx.hasLineOfSight ? 1 : 0) : 1;
      break;
    case 'in_hazard':
      actualValue = ctx.inHazard ? 1 : 0;
      break;
    case 'hazard_dist':
      actualValue = ctx.hazardDistance !== undefined ? ctx.hazardDistance : 999;
      break;
    case 'confined':
      actualValue = ctx.isConfined ? 1 : 0;
      break;
  }

  if (actualValue === undefined) {
    return false;
  }

  switch (condition.op) {
    case '<':
      return actualValue < condition.value;
    case '<=':
      return actualValue <= condition.value;
    case '>':
      return actualValue > condition.value;
    case '>=':
      return actualValue >= condition.value;
    case '==':
      return Math.abs(actualValue - condition.value) < 0.001;
    case '!=':
      return Math.abs(actualValue - condition.value) >= 0.001;
    default:
      return false;
  }
}

export function evaluateTagLogicSnippet(
  tag: BehavioralTag,
  context: EvaluationContext,
): { modifiers: Record<string, number>; contributions: TagModifierContribution[] } {
  const modifiers: Record<string, number> = {};
  const contributions: TagModifierContribution[] = [];

  if (tag.aiModifiers) {
    for (const [actionId, val] of Object.entries(tag.aiModifiers)) {
      if (typeof val === 'number' && Number.isFinite(val) && val !== 0) {
        modifiers[actionId] = (modifiers[actionId] ?? 0) + val;
        contributions.push({
          tagName: tag.name,
          actionId,
          value: val,
          reason: `Base tag modifier`,
        });
      }
    }
  }

  const parsed = tag.parsed ?? parseLogicSnippet(tag.logicSnippet || '');

  for (const [actionId, val] of Object.entries(parsed.baseModifiers)) {
    if (tag.aiModifiers?.[actionId] === undefined) {
      modifiers[actionId] = (modifiers[actionId] ?? 0) + val;
      contributions.push({
        tagName: tag.name,
        actionId,
        value: val,
        reason: `Snippet static bias`,
      });
    }
  }

  for (const rule of parsed.rules) {
    let isTriggered = false;

    if (rule.loreScriptCondition) {
      const execCtx: ExecutionContext = {
        actor: null,
        target: null,
        self: null,
        bindings: {
          health: context.healthPct !== undefined ? context.healthPct : 1.0,
          hp: context.healthPct !== undefined ? context.healthPct : 1.0,
          distance: context.distance !== undefined ? context.distance : 5,
          dist: context.distance !== undefined ? context.distance : 5,
          range: context.distance !== undefined ? context.distance : 5,
          threat: context.threatLevel !== undefined ? context.threatLevel : 0,
          danger: context.threatLevel !== undefined ? context.threatLevel : 0,
          has_los: context.hasLineOfSight !== undefined ? (context.hasLineOfSight ? 1 : 0) : 1,
          hasLineOfSight: context.hasLineOfSight !== undefined ? (context.hasLineOfSight ? 1 : 0) : 1,
          los: context.hasLineOfSight !== undefined ? (context.hasLineOfSight ? 1 : 0) : 1,
          cover: context.coverLevel ?? 'none',
          wall_dist: context.nearestWallDistance !== undefined ? context.nearestWallDistance : 999,
          wall_distance: context.nearestWallDistance !== undefined ? context.nearestWallDistance : 999,
          in_hazard: context.inHazard ? 1 : 0,
          inHazard: context.inHazard ? 1 : 0,
          hazard_dist: context.hazardDistance !== undefined ? context.hazardDistance : 999,
          hazard_type: context.hazardType ?? 'none',
          confined: context.isConfined ? 1 : 0,
        },
      };

      const res = evaluateCondition(rule.loreScriptCondition, execCtx);
      if (!res.error) {
        isTriggered = res.value;
      } else if (rule.condition) {
        isTriggered = testCondition(rule.condition, context);
      }
    } else if (rule.condition) {
      isTriggered = testCondition(rule.condition, context);
    } else {
      isTriggered = true;
    }

    if (isTriggered) {
      for (const [actionId, delta] of Object.entries(rule.modifiers)) {
        modifiers[actionId] = (modifiers[actionId] ?? 0) + delta;
        contributions.push({
          tagName: tag.name,
          actionId,
          value: delta,
          reason: rule.description || `Condition [${rule.raw}] triggered`,
        });
      }
    }
  }

  return { modifiers, contributions };
}

export function evaluateAllTagModifiers(
  tags: BehavioralTag[],
  context: EvaluationContext,
): {
  totalModifiers: Record<string, number>;
  contributionsByAction: Record<string, TagModifierContribution[]>;
} {
  const totalModifiers: Record<string, number> = {};
  const contributionsByAction: Record<string, TagModifierContribution[]> = {};

  for (const tag of tags) {
    const { contributions } = evaluateTagLogicSnippet(tag, context);
    for (const c of contributions) {
      totalModifiers[c.actionId] = (totalModifiers[c.actionId] ?? 0) + c.value;
      if (!contributionsByAction[c.actionId]) {
        contributionsByAction[c.actionId] = [];
      }
      contributionsByAction[c.actionId].push(c);
    }
  }

  return { totalModifiers, contributionsByAction };
}

export const DEFAULT_BEHAVIORAL_TAGS: readonly BehavioralTag[] = [
  {
    name: 'archer',
    label: 'Archer / Marksman',
    category: 'combat',
    color: '#06b6d4',
    description:
      'High ranged attack affinity, kites targets, and retreats when pressed in close-quarters melee.',
    aiModifiers: {
      '@ACT:attack_ranged': 40,
      '@ACT:attack_melee': -30,
    },
    logicSnippet: `// #archer: Marksman Tactical Directive
@ACT:attack_ranged += 40;
@ACT:attack_melee -= 30;
IF distance < 2 THEN @ACT:flee += 40;
IF distance >= 3 THEN @ACT:attack_ranged += 20;`,
  },
  {
    name: 'coward',
    label: 'Coward / Timid',
    category: 'psychology',
    color: '#f59e0b',
    description:
      'Extreme self-preservation drive. Shuns close combat and flees readily under threat or damage.',
    aiModifiers: {
      '@ACT:flee': 50,
      '@ACT:seek_healing': 25,
      '@ACT:attack_melee': -45,
    },
    logicSnippet: `// #coward: Self-Preservation Directive
@ACT:flee += 50;
@ACT:seek_healing += 25;
@ACT:attack_melee -= 45;
IF threat > 3 THEN @ACT:flee += 35;
IF health < 0.6 THEN @ACT:flee += 30;`,
  },
  {
    name: 'living',
    label: 'Living / Biological',
    category: 'biology',
    color: '#10b981',
    description: 'Biological organism governed by mortality, fatigue, and recovery instincts.',
    aiModifiers: {
      '@ACT:seek_healing': 20,
      '@ACT:sleep': 15,
    },
    logicSnippet: `// #living: Biological Homeostasis
@ACT:seek_healing += 20;
@ACT:sleep += 15;
IF health < 0.4 THEN @ACT:seek_healing += 35; @ACT:flee += 20;`,
  },
  {
    name: 'berserker',
    label: 'Berserker / Reckless',
    category: 'combat',
    color: '#ef4444',
    description:
      'Unrelenting melee frenzy. Bloodlust escalates as health drops, steadfastly refusing retreat.',
    aiModifiers: {
      '@ACT:attack_melee': 50,
      '@ACT:flee': -60,
      '@ACT:seek_healing': -20,
    },
    logicSnippet: `// #berserker: Frenzy Directive
@ACT:attack_melee += 50;
@ACT:flee -= 60;
@ACT:seek_healing -= 20;
IF health < 0.5 THEN @ACT:attack_melee += 35;`,
  },
  {
    name: 'healer',
    label: 'Healer / Restorative',
    category: 'tactical',
    color: '#3b82f6',
    description:
      'Support and aid specialist. Prioritizes restorative interventions and minimizes frontline clash.',
    aiModifiers: {
      '@ACT:seek_healing': 45,
      '@ACT:attack_melee': -35,
      '@ACT:barter': 15,
    },
    logicSnippet: `// #healer: Restoration Directive
@ACT:seek_healing += 45;
@ACT:attack_melee -= 35;
@ACT:barter += 15;
IF health < 0.7 THEN @ACT:seek_healing += 25;`,
  },
  {
    name: 'skirmisher',
    label: 'Skirmisher / Mobile',
    category: 'tactical',
    color: '#8b5cf6',
    description: 'Hit-and-run tactics, maintains perimeter spacing and strikes with opportunism.',
    aiModifiers: {
      '@ACT:attack_ranged': 30,
      '@ACT:flee': 25,
    },
    logicSnippet: `// #skirmisher: Fluid Mobile Combat
@ACT:attack_ranged += 30;
@ACT:flee += 25;
IF distance < 2 THEN @ACT:flee += 30;
IF distance >= 2 THEN @ACT:attack_ranged += 15;`,
  },
  {
    name: 'construct',
    label: 'Construct / Automaton',
    category: 'biology',
    color: '#64748b',
    description:
      'Inorganic mechanical entity. Immune to fatigue and fear; unaffected by biological drives.',
    aiModifiers: {
      '@ACT:sleep': -80,
      '@ACT:flee': -40,
      '@ACT:attack_melee': 20,
    },
    logicSnippet: `// #construct: Non-Biological Automaton
@ACT:sleep -= 80;
@ACT:flee -= 40;
@ACT:attack_melee += 20;`,
  },
  {
    name: 'diplomat',
    label: 'Diplomat / Merchant',
    category: 'social',
    color: '#ec4899',
    description: 'Socially oriented entity seeking barter and de-escalation over physical conflict.',
    aiModifiers: {
      '@ACT:barter': 50,
      '@ACT:attack_melee': -45,
      '@ACT:flee': 15,
    },
    logicSnippet: `// #diplomat: Pacifist Engagement
@ACT:barter += 50;
@ACT:attack_melee -= 45;
@ACT:flee += 15;
IF threat > 4 THEN @ACT:flee += 30;`,
  },
] as const;

export interface BehavioralTagPort {
  loadCustomTags: () => BehavioralTag[];
  saveCustomTags: (tags: BehavioralTag[]) => void;
}

let inMemoryBehavioralTags: BehavioralTag[] = [];

let activeBehavioralTagPort: BehavioralTagPort = {
  loadCustomTags: () => inMemoryBehavioralTags,
  saveCustomTags: (tags) => {
    inMemoryBehavioralTags = [...tags];
  },
};

export function configureBehavioralTagPort(port: BehavioralTagPort): void {
  activeBehavioralTagPort = port;
}

export function loadAllBehavioralTags(): BehavioralTag[] {
  const result = new Map<string, BehavioralTag>();

  for (const def of DEFAULT_BEHAVIORAL_TAGS) {
    result.set(def.name.toLowerCase(), {
      ...def,
      parsed: parseLogicSnippet(def.logicSnippet),
    });
  }

  for (const item of activeBehavioralTagPort.loadCustomTags()) {
    if (item && item.name) {
      const normName = item.name.toLowerCase().replace(/^[#@]/, '');
      result.set(normName, {
        ...item,
        name: normName,
        parsed: parseLogicSnippet(item.logicSnippet || ''),
      });
    }
  }

  return Array.from(result.values());
}

export function saveBehavioralTagsToCache(tags: BehavioralTag[]): void {
  activeBehavioralTagPort.saveCustomTags(tags);
}
