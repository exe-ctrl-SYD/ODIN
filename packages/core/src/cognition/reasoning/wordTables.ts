// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/src/cognition/reasoning/wordTables.ts | @lang: typescript | @theory: Injectable Prototype-Safe Word Tables
// @intent: Provide injectable, prototype-safe roleWordTable and slotFamilyTable containers with minimal neutral test fixtures only (zero story-specific words).

import { compareCodeUnit } from '../../kernel/fixedMath';
import type {
  RoleWordEntry,
  RoleWordInput,
  SlotFamilyEntry,
  SlotFamilyInput,
  WordTables,
  WordTablesInput,
} from './claimTypes';

const hasOwn = Object.prototype.hasOwnProperty;

function normalizeKey(raw: string): string {
  return raw.trim().toLowerCase();
}

function readRoleEntries(
  input?: ReadonlyMap<string, RoleWordInput> | Readonly<Record<string, RoleWordInput>>,
): Array<readonly [string, RoleWordInput]> {
  if (!input) return [];
  if (input instanceof Map) {
    return Array.from(input.entries()).sort(([a], [b]) => compareCodeUnit(a, b));
  }
  const out: Array<readonly [string, RoleWordInput]> = [];
  const keys = Object.keys(input).sort(compareCodeUnit);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (!hasOwn.call(input, k)) continue;
    out.push([k, (input as Readonly<Record<string, RoleWordInput>>)[k]]);
  }
  return out;
}

function readSlotFamilyEntries(
  input?: ReadonlyMap<string, SlotFamilyInput> | Readonly<Record<string, SlotFamilyInput>>,
): Array<readonly [string, SlotFamilyInput]> {
  if (!input) return [];
  if (input instanceof Map) {
    return Array.from(input.entries()).sort(([a], [b]) => compareCodeUnit(a, b));
  }
  const out: Array<readonly [string, SlotFamilyInput]> = [];
  const keys = Object.keys(input).sort(compareCodeUnit);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (!hasOwn.call(input, k)) continue;
    out.push([k, (input as Readonly<Record<string, SlotFamilyInput>>)[k]]);
  }
  return out;
}

function readStringMap(
  input: ReadonlyMap<string, string> | Readonly<Record<string, string>>,
): Map<string, string> {
  const result = new Map<string, string>();
  if (input instanceof Map) {
    const keys = Array.from(input.keys()).sort(compareCodeUnit);
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      const normK = normalizeKey(k);
      const val = input.get(k);
      if (normK && typeof val === 'string') {
        result.set(normK, normalizeKey(val));
      }
    }
    return result;
  }
  const keys = Object.keys(input).sort(compareCodeUnit);
  for (let i = 0; i < keys.length; i += 1) {
    const k = keys[i];
    if (!hasOwn.call(input, k)) continue;
    const normK = normalizeKey(k);
    const val = (input as Readonly<Record<string, string>>)[k];
    if (normK && typeof val === 'string') {
      result.set(normK, normalizeKey(val));
    }
  }
  return result;
}

/**
 * Builds immutable, prototype-safe WordTables indexed by lowercase key and alias.
 */
export function createWordTables(input: WordTablesInput = {}): WordTables {
  const roleWordTable = new Map<string, RoleWordEntry>();
  const roleEntries = readRoleEntries(input.roleWordTable);

  for (let i = 0; i < roleEntries.length; i += 1) {
    const [rawKey, entry] = roleEntries[i];
    if (!entry || typeof entry.canonicalRole !== 'string') continue;
    const key = normalizeKey(rawKey);
    if (!key) continue;
    const frozenAliases = entry.aliases
      ? entry.aliases.map((a) => normalizeKey(a)).filter((a) => a.length > 0)
      : undefined;
    const normalizedEntry: RoleWordEntry = {
      canonicalRole: normalizeKey(entry.canonicalRole),
      ...(entry.entityKind ? { entityKind: normalizeKey(entry.entityKind) } : {}),
      ...(frozenAliases && frozenAliases.length > 0 ? { aliases: frozenAliases } : {}),
    };
    roleWordTable.set(key, normalizedEntry);
    if (frozenAliases) {
      for (let j = 0; j < frozenAliases.length; j += 1) {
        const alias = frozenAliases[j];
        if (!roleWordTable.has(alias)) {
          roleWordTable.set(alias, normalizedEntry);
        }
      }
    }
  }

  const slotFamilyTable = new Map<string, SlotFamilyEntry>();
  const slotEntries = readSlotFamilyEntries(input.slotFamilyTable);

  for (let i = 0; i < slotEntries.length; i += 1) {
    const [rawKey, entry] = slotEntries[i];
    if (!entry || !entry.values) continue;
    const familyId = normalizeKey(entry.familyId || rawKey);
    if (!familyId) continue;
    const values = readStringMap(entry.values);
    const relationHints = entry.relationHints
      ? entry.relationHints.map((h) => normalizeKey(h)).filter((h) => h.length > 0)
      : undefined;
    slotFamilyTable.set(familyId, {
      familyId,
      mutuallyExclusive: entry.mutuallyExclusive !== false,
      values,
      ...(relationHints && relationHints.length > 0 ? { relationHints } : {}),
    });
  }

  return { roleWordTable, slotFamilyTable };
}

export const EMPTY_WORD_TABLES: WordTables = createWordTables();

/**
 * Minimal neutral domain-general fixture tables for unit tests only.
 * Contains zero story-specific words.
 */
export const NEUTRAL_TEST_WORD_TABLES: WordTables = createWordTables({
  roleWordTable: new Map<string, RoleWordInput>([
    ['caretaker', { canonicalRole: 'caretaker', entityKind: 'person', aliases: ['steward'] }],
    ['inspector', { canonicalRole: 'inspector', entityKind: 'person', aliases: ['auditor'] }],
    ['operator', { canonicalRole: 'operator', entityKind: 'person', aliases: ['technician'] }],
  ]),
  slotFamilyTable: new Map<string, SlotFamilyInput>([
    [
      'completion',
      {
        familyId: 'completion',
        mutuallyExclusive: true,
        values: new Map([
          ['completed', 'completed'],
          ['done', 'completed'],
          ['finished', 'completed'],
          ['incomplete', 'pending'],
          ['pending', 'pending'],
          ['unfinished', 'pending'],
        ]),
        relationHints: ['status', 'finish', 'complete'],
      },
    ],
    [
      'presence',
      {
        familyId: 'presence',
        mutuallyExclusive: true,
        values: new Map([
          ['absent', 'absent'],
          ['away', 'absent'],
          ['gone', 'absent'],
          ['here', 'present'],
          ['present', 'present'],
        ]),
        relationHints: ['be', 'remain', 'stay'],
      },
    ],
    [
      'status_open',
      {
        familyId: 'status_open',
        mutuallyExclusive: true,
        values: new Map([
          ['closed', 'closed'],
          ['locked', 'closed'],
          ['open', 'open'],
          ['shut', 'closed'],
          ['unlocked', 'open'],
        ]),
        relationHints: ['be', 'open', 'close', 'lock', 'unlock'],
      },
    ],
    [
      'vitality',
      {
        familyId: 'vitality',
        mutuallyExclusive: true,
        values: new Map([
          ['alive', 'alive'],
          ['dead', 'deceased'],
          ['deceased', 'deceased'],
          ['living', 'alive'],
        ]),
        relationHints: ['be', 'die', 'live'],
      },
    ],
  ]),
});

export function lookupRoleWord(tables: WordTables, word: string): RoleWordEntry | null {
  if (!tables?.roleWordTable || typeof word !== 'string') return null;
  const key = normalizeKey(word);
  if (!key) return null;
  return tables.roleWordTable.get(key) ?? null;
}

export interface SlotFamilyLookupMatch {
  readonly familyId: string;
  readonly canonicalValue: string;
  readonly mutuallyExclusive: boolean;
}

export function lookupSlotFamilyValue(tables: WordTables, word: string): SlotFamilyLookupMatch | null {
  if (!tables?.slotFamilyTable || typeof word !== 'string') return null;
  const key = normalizeKey(word);
  if (!key) return null;

  const familyIds = Array.from(tables.slotFamilyTable.keys()).sort(compareCodeUnit);
  for (let i = 0; i < familyIds.length; i += 1) {
    const familyId = familyIds[i];
    const family = tables.slotFamilyTable.get(familyId);
    if (!family) continue;
    const canonicalValue = family.values.get(key);
    if (canonicalValue !== undefined) {
      return {
        familyId: family.familyId,
        canonicalValue,
        mutuallyExclusive: family.mutuallyExclusive,
      };
    }
  }
  return null;
}
