// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/src/cognition/reasoning/claimTypes.ts | @lang: typescript | @theory: Deterministic Claim Representation
// @intent: Define pure domain-general ClaimRecord, modality, polarity, time-cue, word-table, and sealed-safe corpus statistics types for the ODIN reasoning layer.

import type { CoreWorldState } from '../../persistence/store';

export type ClaimMode = 'fact' | 'intention' | 'expectation' | 'hypothetical' | 'comparison';

export type ClaimPolarity = 'yes' | 'no';

export type ClaimTimeCueKind =
  | 'clock'
  | 'relative'
  | 'sequence'
  | 'duration'
  | 'frequency'
  | 'date_marker';

export interface ClaimTimeCue {
  readonly raw: string;
  readonly kind: ClaimTimeCueKind;
  readonly normalized: string;
}

export interface ClaimToken {
  readonly surface: string;
  readonly lower: string;
  readonly stem: string;
  readonly isNegation: boolean;
  readonly isStopWord: boolean;
  readonly isFirstPerson: boolean;
  readonly index: number;
}

export interface ClaimRecord {
  readonly claimId: string;
  readonly passageId: string;
  readonly sentenceNumber: number;
  readonly storyOrder: number;
  readonly speaker: string | null;
  readonly subject: string | null;
  readonly relation: string;
  readonly value: string;
  readonly polarity: ClaimPolarity;
  readonly mode: ClaimMode;
  readonly timeCues: readonly ClaimTimeCue[];
  readonly quote: string;
  readonly referents: readonly string[];
  readonly holdingPen: boolean;
  readonly isQuotedSpeech?: boolean;
  readonly negationTokens?: readonly string[];
  readonly modeCue?: string | null;
  readonly contentTokens?: readonly string[];
  readonly slotFamily?: string | null;
  readonly roleMentions?: readonly string[];
}

export interface RoleWordEntry {
  readonly canonicalRole: string;
  readonly entityKind?: string;
  readonly aliases?: readonly string[];
}

export interface SlotFamilyEntry {
  readonly familyId: string;
  readonly mutuallyExclusive: boolean;
  readonly values: ReadonlyMap<string, string>;
  readonly relationHints?: readonly string[];
}

export interface WordTables {
  readonly roleWordTable: ReadonlyMap<string, RoleWordEntry>;
  readonly slotFamilyTable: ReadonlyMap<string, SlotFamilyEntry>;
}

export interface RoleWordInput {
  readonly canonicalRole: string;
  readonly entityKind?: string;
  readonly aliases?: readonly string[];
}

export interface SlotFamilyInput {
  readonly familyId: string;
  readonly mutuallyExclusive?: boolean;
  readonly values: ReadonlyMap<string, string> | Readonly<Record<string, string>>;
  readonly relationHints?: readonly string[];
}

export interface WordTablesInput {
  readonly roleWordTable?: ReadonlyMap<string, RoleWordInput> | Readonly<Record<string, RoleWordInput>>;
  readonly slotFamilyTable?: ReadonlyMap<string, SlotFamilyInput> | Readonly<Record<string, SlotFamilyInput>>;
}

export interface ReasoningPassageBoundary {
  readonly state?: string;
  readonly clearance?: string;
}

export interface ReasoningPassageInput {
  readonly passageId: string;
  readonly text: string;
  readonly title?: string;
  readonly storyOrderBase?: number;
  readonly speaker?: string | null;
  readonly passageEntityName?: string | null;
  readonly namedEntities?: readonly string[];
  readonly boundary?: ReasoningPassageBoundary | null;
  readonly parentPlaceNuid?: string | null;
  readonly sealed?: boolean;
}

export interface ClaimExtractionOptions {
  readonly observerRole?: string;
  readonly world?: CoreWorldState | null;
  readonly knownEntities?: readonly string[];
  readonly boundNarratorName?: string | null;
  readonly wordTables?: WordTables;
  readonly defaultSpeaker?: string | null;
  readonly includeSealedForCreator?: boolean;
}

export interface CorpusTermStats {
  readonly visiblePassageCount: number;
  readonly sealedSkippedCount: number;
  readonly docFreq: ReadonlyMap<string, number>;
  readonly idfMilli: ReadonlyMap<string, number>;
}

export interface ClaimExtractionResult {
  readonly claims: readonly ClaimRecord[];
  readonly holdingPenClaims: readonly ClaimRecord[];
  readonly visiblePassageIds: readonly string[];
  readonly sealedSkippedCount: number;
  readonly termStats: CorpusTermStats;
}
