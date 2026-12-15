// @target: /packages/core/src/time/timelineBranches.ts [new file] | @lang: typescript | @theory: Category Theory
// @intent: Model deterministic timeline branching, parallel divergence ripples, and continuous year normalization behind an injectable persistence port.

import { deriveSeed } from '../rng/seedDerivation';
import { compareCodeUnit } from '../kernel/fixedMath';

export interface TimelineBranch {
  id: string;
  name: string;
  isCanon: boolean;
  color: string;
  forkedFromEventId?: string | null;
  forkedFromBranchId?: string | null;
  divergenceDescription?: string;
  createdAt: number;
}

export type TimelineEventImportance = 'minor' | 'major' | 'epochal' | 'cataclysm';

export interface TimelineEvent {
  id: string;
  branchId?: string; // defaults to 'canon'
  entryId: number | null;
  mapId?: string | null;
  dateStr: string;
  year?: number; // numeric year for linear/continuous D3 scaling
  title: string;
  description: string;
  domain?: string; // e.g. 'factions' | 'characters' | 'arcana' | 'locations' | 'relics' | 'lore' | 'system' | 'meta'
  importance?: TimelineEventImportance;
  tags?: string[];
  forkedFromId?: string; // parent event id if this was duplicated/diverged
  divergenceDelta?: {
    cause?: string;
    ripples?: string[];
    variableDeltas?: Record<string, number | string>;
  };
}

export interface LoreDomainConfig {
  id: string;
  name: string;
  shortLabel: string;
  color: string;
  accentClass: string;
  bgClass: string;
  description: string;
}

export interface TimelinePersistencePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  now?(): number;
  nextId?(prefix: string): string;
}

const memoryTimelineStore = new Map<string, string>();
let timelineSeq = 0;

let activeTimelinePort: TimelinePersistencePort = {
  getItem(key: string): string | null {
    return memoryTimelineStore.get(key) ?? null;
  },
  setItem(key: string, value: string): void {
    memoryTimelineStore.set(key, value);
  },
};

export function configureTimelinePersistencePort(port: TimelinePersistencePort): void {
  activeTimelinePort = port;
}

function nextTimelineId(prefix: string, seedContext: string): string {
  timelineSeq += 1;
  if (activeTimelinePort.nextId) {
    return activeTimelinePort.nextId(prefix);
  }
  const hash = deriveSeed('timelineBranches', `${prefix}:${seedContext}:${timelineSeq}`);
  return `${prefix}_${hash.slice(0, 8)}`;
}

function nextTimelineTimestamp(): number {
  timelineSeq += 1;
  return activeTimelinePort.now ? activeTimelinePort.now() : timelineSeq;
}

export const LORE_DOMAINS: LoreDomainConfig[] = [
  {
    id: 'all',
    name: 'All Domains',
    shortLabel: 'All',
    color: '#818cf8',
    accentClass: 'text-indigo-400 border-indigo-500/40 bg-indigo-500/10',
    bgClass: 'bg-indigo-500',
    description: 'Unfiltered pan-domain chronicle across all civilizational vectors.',
  },
  {
    id: 'factions',
    name: 'Factions & Geopolitics',
    shortLabel: 'Factions',
    color: '#f59e0b',
    accentClass: 'text-amber-400 border-amber-500/40 bg-amber-500/10',
    bgClass: 'bg-amber-500',
    description: 'Kingdoms, pacts, border wars, councils, and imperial treaties.',
  },
  {
    id: 'arcana',
    name: 'Arcana & Anomalies',
    shortLabel: 'Arcana',
    color: '#06b6d4',
    accentClass: 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10',
    bgClass: 'bg-cyan-500',
    description: 'Planar rifts, primordial spells, aetherial surges, and eldritch awakenings.',
  },
  {
    id: 'characters',
    name: 'Dynasties & Characters',
    shortLabel: 'Dynasties',
    color: '#10b981',
    accentClass: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
    bgClass: 'bg-emerald-500',
    description: 'Bloodlines, monarch coronations, heroic deeds, and tragic demises.',
  },
  {
    id: 'locations',
    name: 'Geography & Cataclysms',
    shortLabel: 'Geography',
    color: '#3b82f6',
    accentClass: 'text-blue-400 border-blue-500/40 bg-blue-500/10',
    bgClass: 'bg-blue-500',
    description: 'Foundings of citadels, tectonic fractures, floods, and geographic shifts.',
  },
  {
    id: 'relics',
    name: 'Relics & Wonders',
    shortLabel: 'Relics',
    color: '#a855f7',
    accentClass: 'text-purple-400 border-purple-500/40 bg-purple-500/10',
    bgClass: 'bg-purple-500',
    description: 'Forging of sacred regalia, lost primordial artifacts, and superstructures.',
  },
  {
    id: 'lore',
    name: 'General Lore',
    shortLabel: 'Lore',
    color: '#94a3b8',
    accentClass: 'text-slate-300 border-slate-600/40 bg-slate-800/40',
    bgClass: 'bg-slate-400',
    description: 'Worldbuilding milestones, customs, folklore, and general historical entries.',
  },
  {
    id: 'system',
    name: 'System & Mechanics',
    shortLabel: 'Rules',
    color: '#ec4899',
    accentClass: 'text-pink-400 border-pink-500/40 bg-pink-500/10',
    bgClass: 'bg-pink-500',
    description: 'Campaign rule shifts, mechanical homebrew, and ruleset evolutions.',
  },
  {
    id: 'meta',
    name: 'Chronicle Meta',
    shortLabel: 'Meta',
    color: '#64748b',
    accentClass: 'text-slate-400 border-slate-700 bg-slate-900',
    bgClass: 'bg-slate-500',
    description: 'Narrative chapters, session journals, and campaign director notes.',
  },
];

/**
 * Parses numeric temporal year from arbitrary dateStr, supporting CE/BCE, Cycle, Age, or negative years.
 */
export function parseEventYear(dateStr: string, fallbackIndex = 0): number {
  if (!dateStr) return fallbackIndex * 100;
  const isBce = /bce|bc|before/i.test(dateStr);
  const match = dateStr.match(/-?\d[\d,.]*/);
  if (match) {
    const cleaned = match[0].replace(/,/g, '');
    const num = parseFloat(cleaned);
    if (!isNaN(num)) {
      return isBce && num > 0 ? -num : num;
    }
  }
  const cycleMatch = dateStr.match(/cycle\s*(\d+)/i) || dateStr.match(/age\s*(\d+)/i);
  if (cycleMatch) {
    const cycleNum = parseInt(cycleMatch[1], 10);
    return cycleNum * 100;
  }
  let hash = 0;
  for (let i = 0; i < dateStr.length; i++) {
    hash = (hash << 5) - hash + dateStr.charCodeAt(i);
  }
  return 1000 + (Math.abs(hash) % 1500) + fallbackIndex * 10;
}

/**
 * Resolves the effective domain for an event using explicit setting, linked entity, or keyword inference.
 */
export function resolveEventDomain(
  event: Partial<TimelineEvent>,
  entries?: Array<{ id: number; type: string; tags?: string[] }>,
): string {
  if (event.domain && event.domain !== 'all') return event.domain.toLowerCase();

  if (event.entryId && entries) {
    const entry = entries.find((e) => e.id === event.entryId);
    if (entry) {
      const t = entry.type?.toLowerCase();
      if (t === 'faction') return 'factions';
      if (t === 'character') return 'characters';
      if (t === 'location') return 'locations';
      if (t === 'item') return 'relics';
      if (t === 'event') return 'lore';
      if (['rule', 'class', 'mechanic', 'homebrew', 'trait'].includes(t)) return 'system';
      if (['scene', 'chapter', 'session_note', 'outline'].includes(t)) return 'meta';
    }
  }

  const text = `${event.title ?? ''} ${event.description ?? ''}`.toLowerCase();
  if (
    text.includes('treaty') ||
    text.includes('war') ||
    text.includes('council') ||
    text.includes('faction') ||
    text.includes('kingdom') ||
    text.includes('empire') ||
    text.includes('concordat') ||
    text.includes('siege') ||
    text.includes('rebellion')
  ) {
    return 'factions';
  }
  if (
    text.includes('arcane') ||
    text.includes('spell') ||
    text.includes('rift') ||
    text.includes('aether') ||
    text.includes('magic') ||
    text.includes('celestial') ||
    text.includes('void') ||
    text.includes('shattering')
  ) {
    return 'arcana';
  }
  if (
    text.includes('king') ||
    text.includes('queen') ||
    text.includes('monarch') ||
    text.includes('lord') ||
    text.includes('coronation') ||
    text.includes('birth') ||
    text.includes('assassin') ||
    text.includes('bloodline') ||
    text.includes('hero')
  ) {
    return 'characters';
  }
  if (
    text.includes('citadel') ||
    text.includes('city') ||
    text.includes('realm') ||
    text.includes('mountain') ||
    text.includes('earthquake') ||
    text.includes('founding') ||
    text.includes('ruins') ||
    text.includes('spire')
  ) {
    return 'locations';
  }
  if (
    text.includes('relic') ||
    text.includes('blade') ||
    text.includes('sword') ||
    text.includes('tome') ||
    text.includes('artifact') ||
    text.includes('crown') ||
    text.includes('vault') ||
    text.includes('core')
  ) {
    return 'relics';
  }
  return 'lore';
}

export const DEFAULT_SEED_EVENTS: TimelineEvent[] = [
  {
    id: 'seed-evt-1',
    branchId: 'canon',
    entryId: null,
    dateStr: 'Cycle 142',
    year: 142,
    title: 'The Shattering of the Sky Vault',
    description:
      'The celestial firmament cracked above the ancient world, showering mortal realms with crystallized aether shards and awakening planar anomalies.',
    domain: 'arcana',
    importance: 'cataclysm',
  },
  {
    id: 'seed-evt-2',
    branchId: 'canon',
    entryId: null,
    dateStr: 'Cycle 310',
    year: 310,
    title: 'Erection of the Obsidian Citadel',
    description:
      'First high fortress of the Black Iron Sovereignty raised upon the basalt crags of Mount Vael to quarantine wild rift currents.',
    domain: 'locations',
    importance: 'major',
  },
  {
    id: 'seed-evt-3',
    branchId: 'canon',
    entryId: null,
    dateStr: 'Cycle 580',
    year: 580,
    title: 'The Concordat of Nine Spires',
    description:
      'Nine sovereign factions ratified the Golden Non-Interference Compact, defining territorial aether boundaries and establishing neutrality covenants.',
    domain: 'factions',
    importance: 'epochal',
  },
  {
    id: 'seed-evt-4',
    branchId: 'canon',
    entryId: null,
    dateStr: 'Cycle 820',
    year: 820,
    title: 'Coronation of the Hollow Monarch',
    description:
      'High Prince Malakor donned the Obsidian Diadem, inaugurating the Cenotaph Dynasty despite warnings from the Augur Synod.',
    domain: 'characters',
    importance: 'major',
  },
  {
    id: 'seed-evt-5',
    branchId: 'canon',
    entryId: null,
    dateStr: 'Cycle 1140',
    year: 1140,
    title: 'Discovery of the Sunken Aether Core',
    description:
      'Subterranean miners unearth a self-resonant chronal engine beneath the Salt Basin, sparking illicit trade wars among guild syndicates.',
    domain: 'relics',
    importance: 'minor',
  },
  {
    id: 'seed-evt-6',
    branchId: 'canon',
    entryId: null,
    dateStr: 'Cycle 1490',
    year: 1490,
    title: 'The Great Sundering of Border Gates',
    description:
      'Renegade warbands collapse the mountain passes, breaking four centuries of peace and throwing northern valleys into open civil war.',
    domain: 'factions',
    importance: 'cataclysm',
  },
  {
    id: 'seed-evt-7',
    branchId: 'canon',
    entryId: null,
    dateStr: 'Cycle 1720',
    year: 1720,
    title: 'Ascension of the Weaver Order',
    description:
      'A collegiate of chronomancers establishes the Celestial Orrery, mapping temporal eddies and predicting reality divergences.',
    domain: 'arcana',
    importance: 'epochal',
  },
  {
    id: 'seed-evt-8',
    branchId: 'canon',
    entryId: null,
    dateStr: 'Cycle 1980',
    year: 1980,
    title: 'The Quiet Treaty of the Salt Marshes',
    description:
      'Exhausted by decades of attrition, remnant houses ink an armistice, ceding outer boundary marches to independent guilds.',
    domain: 'factions',
    importance: 'minor',
  },
];

export const CANON_BRANCH_ID = 'canon';

export const DEFAULT_CANON_BRANCH: TimelineBranch = {
  id: CANON_BRANCH_ID,
  name: 'Canon Reality',
  isCanon: true,
  color: '#6366f1',
  createdAt: 0,
};

export const TIMELINE_EVENTS_STORAGE_KEY = 'lore-timelines';
export const TIMELINE_BRANCHES_STORAGE_KEY = 'lore-timeline-branches';

export const PRESET_BRANCH_COLORS = [
  '#f43f5e',
  '#ec4899',
  '#a855f7',
  '#06b6d4',
  '#10b981',
  '#f59e0b',
  '#64748b',
];

/**
 * Loads all timeline branches from persistent storage.
 */
export function loadTimelineBranches(): TimelineBranch[] {
  try {
    const raw = activeTimelinePort.getItem(TIMELINE_BRANCHES_STORAGE_KEY);
    if (!raw) return [DEFAULT_CANON_BRANCH];
    const parsed: TimelineBranch[] = JSON.parse(raw);
    if (!parsed.some((b) => b.id === CANON_BRANCH_ID)) {
      return [DEFAULT_CANON_BRANCH, ...parsed];
    }
    return parsed;
  } catch {
    return [DEFAULT_CANON_BRANCH];
  }
}

/**
 * Saves timeline branches to persistent storage.
 */
export function saveTimelineBranches(branches: TimelineBranch[]): void {
  try {
    activeTimelinePort.setItem(TIMELINE_BRANCHES_STORAGE_KEY, JSON.stringify(branches));
  } catch {
    // ignore storage errors
  }
}

/**
 * Loads timeline events and normalizes them with default branch assignments.
 */
export function loadTimelineEvents(): TimelineEvent[] {
  try {
    const raw = activeTimelinePort.getItem(TIMELINE_EVENTS_STORAGE_KEY);
    if (!raw) {
      saveTimelineEvents(DEFAULT_SEED_EVENTS);
      return DEFAULT_SEED_EVENTS;
    }
    const parsed: TimelineEvent[] = JSON.parse(raw);
    if (!parsed || parsed.length === 0) {
      saveTimelineEvents(DEFAULT_SEED_EVENTS);
      return DEFAULT_SEED_EVENTS;
    }
    return parsed.map((e, idx) => ({
      ...e,
      branchId: e.branchId || CANON_BRANCH_ID,
      year: typeof e.year === 'number' ? e.year : parseEventYear(e.dateStr, idx),
      domain: e.domain || 'lore',
      importance: e.importance || 'minor',
    }));
  } catch {
    return DEFAULT_SEED_EVENTS;
  }
}

/**
 * Saves timeline events sorted by chronological dateStr.
 */
export function saveTimelineEvents(events: TimelineEvent[]): void {
  try {
    const sorted = [...events].sort((a, b) => compareCodeUnit(a.dateStr, b.dateStr));
    activeTimelinePort.setItem(TIMELINE_EVENTS_STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // ignore storage errors
  }
}

/**
 * Simulates the ripple effects of a "What If?" historical divergence.
 * Generates thematic butterfly effects and LoreScript variable shifts.
 */
export function generateDivergenceRipples(
  _originalEvent: TimelineEvent,
  divergentChange: string,
): {
  ripples: string[];
  variableDeltas: Record<string, number | string>;
} {
  const p = divergentChange.toLowerCase();
  const ripples: string[] = [];
  const variableDeltas: Record<string, number | string> = {};

  if (p.includes('assassin') || p.includes('kill') || p.includes('murder') || p.includes('slain') || p.includes('death')) {
    ripples.push('Power vacuum triggers sudden factional skirmishes across border regions.');
    ripples.push('Allied council fragments into paranoid infighting and covert espionage.');
    ripples.push('Secret trade treaties collapse, destabilizing local market currencies.');
    variableDeltas['Global_Tension'] = 90;
    variableDeltas['Faction_Subversion'] = 85;
    variableDeltas['Political_Unrest'] = 75;
  } else if (p.includes('fail') || p.includes('loss') || p.includes('destroyed') || p.includes('fell')) {
    ripples.push('The ancient defensive boundary remains broken, allowing anomalies to surge.');
    ripples.push('Refugee caravans flood neighbouring sanctuaries, straining resources.');
    ripples.push('Forbidden relics are recovered by rival syndicate agents.');
    variableDeltas['Calamity_Progress'] = 70;
    variableDeltas['Global_Tension'] = 80;
    variableDeltas['Wilderness_Exploration'] = 30;
  } else if (p.includes('survive') || p.includes('saved') || p.includes('spared') || p.includes('win') || p.includes('prevent')) {
    ripples.push('The defensive line holds; an unprecedented era of defensive fortification begins.');
    ripples.push('Scholars decode key seals without fear of immediate siege.');
    ripples.push('Tension decreases, but conspirators retreat further underground.');
    variableDeltas['Era_Peace'] = 80;
    variableDeltas['Global_Tension'] = 30;
    variableDeltas['Occult_Activity'] = 45;
  } else {
    const quotedChange = `"${divergentChange}"`;
    ripples.push(`A subtle temporal eddy forms from ${quotedChange}.`);
    ripples.push('Minor discrepancies in records begin to propagate through local guilds.');
    variableDeltas['Divergence_Entropy'] = 50;
  }

  return {
    ripples,
    variableDeltas,
  };
}

/**
 * Creates a duplicate "What If?" branch forking from an existing event.
 */
export function forkTimelineBranch({
  sourceEvent,
  existingBranches,
  allEvents,
  branchName,
  divergenceTitle,
  divergenceDescription,
}: {
  sourceEvent: TimelineEvent;
  existingBranches: TimelineBranch[];
  allEvents: TimelineEvent[];
  branchName: string;
  divergenceTitle: string;
  divergenceDescription: string;
}): {
  newBranch: TimelineBranch;
  updatedBranches: TimelineBranch[];
  updatedEvents: TimelineEvent[];
  divergentEvent: TimelineEvent;
} {
  const branchId = nextTimelineId('branch', `${sourceEvent.id}:${branchName}`);
  const colorIndex = existingBranches.length % PRESET_BRANCH_COLORS.length;
  const color = PRESET_BRANCH_COLORS[colorIndex];

  const newBranch: TimelineBranch = {
    id: branchId,
    name: branchName.trim() || `What If: ${sourceEvent.title}`,
    isCanon: false,
    color,
    forkedFromEventId: sourceEvent.id,
    forkedFromBranchId: sourceEvent.branchId || CANON_BRANCH_ID,
    divergenceDescription,
    createdAt: nextTimelineTimestamp(),
  };

  const rippleEffect = generateDivergenceRipples(sourceEvent, divergenceDescription);

  const divergentEvent: TimelineEvent = {
    id: nextTimelineId('evt', `${branchId}:${divergenceTitle}`),
    branchId,
    entryId: sourceEvent.entryId,
    mapId: sourceEvent.mapId,
    dateStr: sourceEvent.dateStr,
    title: divergenceTitle.trim() || `[Divergence] ${sourceEvent.title}`,
    description: divergenceDescription.trim() || sourceEvent.description,
    forkedFromId: sourceEvent.id,
    divergenceDelta: {
      cause: divergenceDescription,
      ripples: rippleEffect.ripples,
      variableDeltas: rippleEffect.variableDeltas,
    },
  };

  const updatedBranches = [...existingBranches, newBranch];
  const updatedEvents = [...allEvents, divergentEvent];

  saveTimelineBranches(updatedBranches);
  saveTimelineEvents(updatedEvents);

  return {
    newBranch,
    updatedBranches,
    updatedEvents,
    divergentEvent,
  };
}

/**
 * Duplicates a timeline node in-place or into an existing target branch.
 */
export function duplicateTimelineNode({
  sourceEvent,
  allEvents,
  targetBranchId,
  titleSuffix = ' (Alternate)',
}: {
  sourceEvent: TimelineEvent;
  allEvents: TimelineEvent[];
  targetBranchId?: string;
  titleSuffix?: string;
}): {
  duplicatedEvent: TimelineEvent;
  updatedEvents: TimelineEvent[];
} {
  const branchId = targetBranchId || sourceEvent.branchId || CANON_BRANCH_ID;
  const duplicatedEvent: TimelineEvent = {
    ...sourceEvent,
    id: nextTimelineId('evt', `${sourceEvent.id}:${branchId}`),
    branchId,
    title: `${sourceEvent.title}${titleSuffix}`,
    forkedFromId: sourceEvent.id,
  };

  const updatedEvents = [...allEvents, duplicatedEvent];
  saveTimelineEvents(updatedEvents);

  return {
    duplicatedEvent,
    updatedEvents,
  };
}
