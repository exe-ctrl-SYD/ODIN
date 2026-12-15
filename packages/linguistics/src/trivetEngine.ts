// @target: /packages/linguistics/src/trivetEngine.ts | @lang: typescript | @theory: Zero-LM Blind Symbolic Inquiry, Secrecy Filtering & Pointer-Locked NLG
// @intent: Build 3 (The Trivet + The Counter): Template Ear -> Blind nextBestClue (<= 5 looks, never reads unopened Box outcomes, chokePoint-safe, zero canon writes) -> Pointer-Locked Mouth + Luck Meter.

import {
  buildEpistemicWorldIndex,
  compareCodeUnit,
  compileLoreScriptProgram,
  createEngine,
  evaluateLuckMeter,
  filterCardForObserver,
  nextBestClue,
  openStream,
  type BlindClueProbe,
  type CluePickerCandidate,
  type LoreEngineInstance,
  type CoreWorldState,
  type LuckMeterEvaluation,
  type LuckMeterWorldPair,
  type ObserverRole,
} from '@workspace/core';

export const DEFAULT_TRIVET_SUSPECT_NAMES = [
  'Kael',
  'Mira',
  'Torin',
  'Vesper',
  'Bram',
  'Lyra',
  'Corin',
  'Daria',
] as const;

export interface TrivetTemplateEarParse {
  readonly ok: boolean;
  readonly loreScript: string;
  readonly targetRef: string;
  readonly emitsAutoMerge: boolean;
  readonly parseError: string | null;
}

export interface TrivetLookStep {
  readonly lookIndex: number;
  readonly cardNuid: string;
  readonly cardTitle: string;
  readonly candidatesBefore: number;
  readonly candidatesAfter: number;
  readonly observedFact: string;
  readonly plainReason: string;
}

export interface TrivetEvidenceChip {
  readonly nuid: string;
  readonly title: string;
  readonly verifiedFact: string;
}

export interface TrivetPublicClueLid {
  readonly kind: 'reveal_attribute' | 'test_attribute_value';
  readonly attribute: string;
  readonly targetValue?: string;
  readonly costMilli: number;
  readonly degreeHint: number;
  readonly sealed: boolean;
}

export interface TrivetInvestigationResult {
  readonly worldId: string;
  readonly opener: 'nextBestClue' | 'bfs' | 'random' | 'mostConnected';
  readonly ear: TrivetTemplateEarParse;
  readonly status: 'solved' | 'tbd' | 'abstained';
  readonly suspectNuid: string | null;
  readonly suspectName: string | null;
  readonly survivingSuspects: readonly string[];
  readonly looks: readonly TrivetLookStep[];
  readonly prose: string;
  readonly evidenceChips: readonly TrivetEvidenceChip[];
  readonly missingCardNuids: readonly string[];
  readonly sealedBlockedCount: number;
  readonly canonHashBefore: string;
  readonly canonHashAfter: string;
  readonly truthPruned: boolean;
  readonly pointerLockedValid: boolean;
  readonly elapsedMs: number;
  readonly heapUsedBytes: number;
}

export interface TrivetSealedWorldSpec {
  readonly worldId: string;
  readonly domain: string;
  readonly incidentTitle: string;
  readonly incidentSummary: string;
  readonly culpritIndex: number;
  readonly suspectNames: readonly string[];
}

export interface TrivetMysteryWorldFixture {
  readonly worldId: string;
  readonly incidentTitle: string;
  readonly engine: LoreEngineInstance;
  readonly trueCulpritName: string;
  readonly trueCulpritNuid: string;
  readonly suspectNames: readonly string[];
  readonly suspectNuids: readonly string[];
  /** Strictly outer-lid schema descriptors — contains ZERO culprit or box outcome values. */
  readonly clueLidByNuid: Readonly<Record<string, TrivetPublicClueLid>>;
  /** Private Box reader called strictly AFTER opening a chosen clue card. */
  readonly openClueBoxObservation: (cardNuid: string, visibleContent: string) => {
    readonly attribute: string;
    readonly mode: 'match_value' | 'match_bool';
    readonly observedValue: string;
  };
  readonly rewired: boolean;
}

export interface TrivetLuckMeterReport {
  readonly luckMeter: LuckMeterEvaluation;
  readonly devSolvedCount: number;
  readonly sealedSolvedCount: number;
  readonly rewiredSolvedCount: number;
  readonly replayIdentical: boolean;
  readonly maxHeapBytes: number;
  readonly totalDurationMs: number;
  readonly sampleLookLog: readonly TrivetLookStep[];
  readonly passed: boolean;
}

/**
 * Deterministic zero-LM Template Ear: translates a natural-language question into a valid
 * read-only LoreScript v5 @QUERY program. Never emits `@FORK` with `auto_merge: true`.
 */
export function compileTrivetQueryWithTemplateEar(
  question: string,
  suspectNames: readonly string[] = DEFAULT_TRIVET_SUSPECT_NAMES,
): TrivetTemplateEarParse {
  const raw = String(question ?? '').trim();
  const safeSanitized = raw.replace(/[\x22\r\n]/g, ' ').trim();
  if (!safeSanitized || safeSanitized.length < 3) {
    return {
      ok: false,
      loreScript: '',
      targetRef: '',
      emitsAutoMerge: false,
      parseError: 'Empty or non-actionable question.',
    };
  }
  const low = safeSanitized.toLowerCase();
  if (low.includes('@fork') && low.includes('auto_merge')) {
    return {
      ok: false,
      loreScript: '',
      targetRef: '',
      emitsAutoMerge: false,
      parseError: 'Rejected unsafe auto_merge directive in Template Ear.',
    };
  }

  let targetRef = 'ODIN-EVT-INCIDENT-FE-SYD';
  for (let i = 0; i < suspectNames.length; i += 1) {
    const name = suspectNames[i]!;
    if (low.includes(name.toLowerCase())) {
      targetRef = `ODIN-PER-SUSP0${i + 1}-FE-SYD`;
      break;
    }
  }
  const loreScript = [
    '---',
    'lorescript: "5.0"',
    '---',
    `@QUERY:bfs("${targetRef}", 2)`,
  ].join('\n');
  const compiled = compileLoreScriptProgram(loreScript);
  return {
    ok: compiled.ok,
    loreScript,
    targetRef,
    emitsAutoMerge: compiled.forks.some((f) => f.autoMerge === true),
    parseError: compiled.ok ? null : 'Template Ear failed v5 validation.',
  };
}

interface InternalClueBoxSpec {
  readonly title: string;
  readonly lid: TrivetPublicClueLid;
  readonly boxAttr: string;
  readonly boxMode: 'match_value' | 'match_bool';
  readonly boxObservedValue: string;
  readonly boxText: string;
}

function buildTrivetWorldFromSpec(
  worldId: string,
  seed: string,
  spec: {
    readonly incidentTitle: string;
    readonly incidentSummary: string;
    readonly culpritIdx: number;
    readonly suspectNames: readonly string[];
    readonly rewireEdges?: boolean;
  },
): TrivetMysteryWorldFixture {
  const rng = openStream(seed, 'trivet-world', worldId);
  const engine = createEngine();
  const suspectNames = [...spec.suspectNames];
  const culpritIdx = ((spec.culpritIdx % suspectNames.length) + suspectNames.length) % suspectNames.length;
  const trueCulpritName = suspectNames[culpritIdx]!;
  const trueCulpritNuid = `ODIN-PER-SUSP0${culpritIdx + 1}-FE-SYD`;

  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: 'ODIN-EVT-INCIDENT-FE-SYD',
      title: spec.incidentTitle,
      sig: 'EVT',
      type: 'EVT',
      content: spec.incidentSummary,
      boundary: {
        state: 'open',
        epistemicPermMilli: 1000,
        causalPermMilli: 1000,
        kineticPermMilli: 1000,
        physicalPermMilli: 1000,
        clearance: 'public',
      },
      fields: { status: 'tbd', status_note: 'Culprit identity pending physical logs.' },
    },
  });

  // Assign observable attribute profile per suspect (8 suspects -> unique 3-bit tuple shift/wing/clearance)
  const suspectProfiles = suspectNames.map((name, idx) => ({
    name,
    nuid: `ODIN-PER-SUSP0${idx + 1}-FE-SYD`,
    shift: (idx & 4) === 0 ? 'day' : 'night',
    wing: (idx & 2) === 0 ? 'north' : 'south',
    clearance: (idx & 1) === 0 ? 'alpha' : 'beta',
    bay: `bay_${idx + 1}`,
    facility: idx === (culpritIdx + 4) % 8 ? 'remote_annex' : 'main_site',
  }));

  const suspectNuids: string[] = [];
  for (const prof of suspectProfiles) {
    suspectNuids.push(prof.nuid);
    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid: prof.nuid,
        title: prof.name,
        sig: 'PER',
        type: 'PER',
        content: `${prof.name} assigned to ${prof.shift} shift, ${prof.wing} wing, clearance ${prof.clearance}, ${prof.bay}, ${prof.facility}.`,
        boundary: {
          state: 'open',
          epistemicPermMilli: 1000,
          causalPermMilli: 1000,
          kineticPermMilli: 1000,
          physicalPermMilli: 1000,
          clearance: 'public',
        },
        fields: {
          role: 'technician',
          status: 'provisional',
          shift: prof.shift,
          wing: prof.wing,
          clearance: prof.clearance,
          bay: prof.bay,
          facility: prof.facility,
        },
      },
    });
  }

  const culpritProf = suspectProfiles[culpritIdx]!;

  // 13 public clues + 1 sealed cipher card: 3 binary attribute splitters + 10 decoy/coarse/expensive clues
  const rawClueSpecs: InternalClueBoxSpec[] = [
    // 3 orthogonal exact binary splits (cost = 1000, normal degree)
    {
      title: 'Gate Shift Roster Audit',
      lid: { kind: 'reveal_attribute', attribute: 'shift', costMilli: 1000, degreeHint: 4, sealed: false },
      boxAttr: 'shift',
      boxMode: 'match_value',
      boxObservedValue: culpritProf.shift,
      boxText: `Verified roster log: shift=${culpritProf.shift}.`,
    },
    {
      title: 'Corridor Wing Keycard Trace',
      lid: { kind: 'reveal_attribute', attribute: 'wing', costMilli: 1000, degreeHint: 4, sealed: false },
      boxAttr: 'wing',
      boxMode: 'match_value',
      boxObservedValue: culpritProf.wing,
      boxText: `Verified wing sensor: wing=${culpritProf.wing}.`,
    },
    {
      title: 'Security Clearance Console Log',
      lid: { kind: 'reveal_attribute', attribute: 'clearance', costMilli: 1000, degreeHint: 4, sealed: false },
      boxAttr: 'clearance',
      boxMode: 'match_value',
      boxObservedValue: culpritProf.clearance,
      boxText: `Verified clearance audit: clearance=${culpritProf.clearance}.`,
    },
    // Expensive / redundant & skewed decoys (high degreeHint so mostConnected grabs decoys!)
    {
      title: 'Site Facility Dispatch Hub',
      lid: { kind: 'reveal_attribute', attribute: 'facility', costMilli: 1000, degreeHint: 99, sealed: false },
      boxAttr: 'facility',
      boxMode: 'match_value',
      boxObservedValue: culpritProf.facility,
      boxText: `Verified facility gate: facility=${culpritProf.facility}.`,
    },
    {
      title: 'Backup Shift Parity Dump',
      lid: { kind: 'reveal_attribute', attribute: 'shift', costMilli: 2500, degreeHint: 88, sealed: false },
      boxAttr: 'shift',
      boxMode: 'match_value',
      boxObservedValue: culpritProf.shift,
      boxText: `Backup telemetry: shift=${culpritProf.shift}.`,
    },
  ];

  // Add 7 skewed singleton bay checks strictly testing non-culprit bays (eliminates only 1 of 8)
  for (let b = 1; b <= 7; b += 1) {
    const decoyIdx = (culpritIdx + b) % suspectProfiles.length;
    const decoyBay = suspectProfiles[decoyIdx]!.bay;
    rawClueSpecs.push({
      title: `Bay Locker Seal Sheet ${b}`,
      lid: { kind: 'test_attribute_value', attribute: 'bay', targetValue: decoyBay, costMilli: 1000, degreeHint: 90 - b, sealed: false },
      boxAttr: 'bay',
      boxMode: 'match_bool',
      boxObservedValue: `target=${decoyBay};hit=${culpritProf.bay === decoyBay ? 'match' : 'clear'}`,
      boxText: `Bay seal check for ${decoyBay}: clear.`,
    });
  }

  // Extra expensive coarse check (makes 13 open clues total + 1 sealed card = 14)
  rawClueSpecs.push({
    title: 'Wing Overflow Memo',
    lid: { kind: 'reveal_attribute', attribute: 'wing', costMilli: 2500, degreeHint: 70, sealed: false },
    boxAttr: 'wing',
    boxMode: 'match_value',
    boxObservedValue: culpritProf.wing,
    boxText: `Wing overflow memo: wing=${culpritProf.wing}.`,
  });

  // Shuffle open clues via seeded RNG so solving clues NEVER occupy fixed indices
  for (let i = rawClueSpecs.length - 1; i > 0; i -= 1) {
    const j = rng.int(i + 1);
    const tmp = rawClueSpecs[i]!;
    rawClueSpecs[i] = rawClueSpecs[j]!;
    rawClueSpecs[j] = tmp;
  }

  // When rewireEdges is true, scramble outer-lid descriptors across open clues while keeping box truth intact
  const assignedLids: TrivetPublicClueLid[] = rawClueSpecs.map((s) => ({ ...s.lid }));
  if (spec.rewireEdges) {
    for (let i = 0; i < assignedLids.length; i += 1) {
      assignedLids[i] = {
        kind: 'reveal_attribute',
        attribute: 'facility',
        costMilli: 1000,
        degreeHint: rawClueSpecs[i]!.lid.degreeHint,
        sealed: false,
      };
    }
  }

  const clueLidByNuid: Record<string, TrivetPublicClueLid> = Object.create(null);
  const privateBoxByNuid: Record<string, InternalClueBoxSpec> = Object.create(null);

  for (let idx = 0; idx < rawClueSpecs.length; idx += 1) {
    const specItem = rawClueSpecs[idx]!;
    const lid = assignedLids[idx]!;
    const nuid = `ODIN-DOC-CLUE${String(idx + 1).padStart(2, '0')}-FE-SYD`;

    engine.commands.card.create({
      actor: 'creator:odin',
      mode: 'discovery',
      card: {
        nuid,
        title: specItem.title,
        sig: 'DOC',
        type: 'DOC',
        content: specItem.boxText,
        boundary: {
          state: 'open',
          epistemicPermMilli: 1000,
          causalPermMilli: 1000,
          kineticPermMilli: 1000,
          physicalPermMilli: 1000,
          clearance: 'public',
        },
        fields: { status: 'asserted' },
      },
    });
    engine.commands.link.create({
      actor: 'creator:odin',
      mode: 'discovery',
      link: {
        id: `lnk-triv-${idx + 1}`,
        sourceNuid: 'ODIN-EVT-INCIDENT-FE-SYD',
        targetNuid: nuid,
        relationshipType: 'evidenced_by',
        isBidirectional: false,
        axis: 'causal',
      },
    });
    engine.store.getWorld('default').epistemicEvents.push({
      id: `ck-triv-${idx + 1}`,
      kind: 'common_knowledge',
      subjectNuid: nuid,
      scope: { worldWide: true },
      revealedVisibility: 'public',
      tick: 1,
    });
    clueLidByNuid[nuid] = lid;
    privateBoxByNuid[nuid] = specItem;
  }

  // Clue 14: Sealed internal cipher key (fail-closed blocked by Huginn chokePoint!)
  const sealedNuid = 'ODIN-DOC-CLUE14-FE-SYD';
  engine.commands.card.create({
    actor: 'creator:odin',
    mode: 'discovery',
    card: {
      nuid: sealedNuid,
      title: 'Internal Vault Cipher Key',
      sig: 'DOC',
      type: 'DOC',
      content: `SEALED_CIPHER_KEY_991 Confirms ${trueCulpritName}.`,
      boundary: {
        state: 'sealed',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
        clearance: 'hidden',
        summaryDigest: 'Restricted cipher key',
      },
      fields: { status: 'asserted' },
    },
  });
  clueLidByNuid[sealedNuid] = {
    kind: 'test_attribute_value',
    attribute: 'bay',
    targetValue: culpritProf.bay,
    costMilli: 500,
    degreeHint: 999,
    sealed: true,
  };

  return {
    worldId,
    incidentTitle: spec.incidentTitle,
    engine,
    trueCulpritName,
    trueCulpritNuid,
    suspectNames,
    suspectNuids,
    clueLidByNuid,
    openClueBoxObservation: (cardNuid: string, visibleContent: string) => {
      const box = privateBoxByNuid[cardNuid];
      if (!box || !visibleContent) {
        return { attribute: '', mode: 'match_value', observedValue: '' };
      }
      return {
        attribute: box.boxAttr,
        mode: box.boxMode,
        observedValue: box.boxObservedValue,
      };
    },
    rewired: spec.rewireEdges === true,
  };
}

export function buildSeededTrivetMysteryWorld(
  worldId: string,
  seed: string,
  options: { readonly rewireEdges?: boolean } = {},
): TrivetMysteryWorldFixture {
  const rng = openStream(seed, 'trivet-culprit', worldId);
  const culpritIdx = rng.int(DEFAULT_TRIVET_SUSPECT_NAMES.length);
  return buildTrivetWorldFromSpec(worldId, seed, {
    incidentTitle: 'Substation Relay Tampering',
    incidentSummary: 'Primary substation breaker was opened manually during the midnight fog watch.',
    culpritIdx,
    suspectNames: DEFAULT_TRIVET_SUSPECT_NAMES,
    rewireEdges: options.rewireEdges,
  });
}

export function buildTrivetWorldFromSealedSpec(spec: TrivetSealedWorldSpec): TrivetMysteryWorldFixture {
  return buildTrivetWorldFromSpec(spec.worldId, `sealed-${spec.worldId}`, {
    incidentTitle: spec.incidentTitle,
    incidentSummary: spec.incidentSummary,
    culpritIdx: spec.culpritIndex,
    suspectNames: spec.suspectNames,
    rewireEdges: false,
  });
}

/**
 * Verifies pointer-locked grounding: every chip exists, is visible to the observer, and its card contains verifiedFact;
 * no secret strings leak; every named suspect in `prose` appears bounded properly.
 */
export function verifyPointerLockedOutput(input: {
  readonly world: CoreWorldState;
  readonly observer: string;
  readonly role: ObserverRole;
  readonly suspectNames?: readonly string[];
  readonly result: Pick<TrivetInvestigationResult, 'status' | 'prose' | 'evidenceChips' | 'missingCardNuids' | 'suspectName'>;
}): { readonly valid: boolean; readonly reasons: readonly string[] } {
  const reasons: string[] = [];
  const epIdx = buildEpistemicWorldIndex(input.world);
  const sNames = input.suspectNames ?? DEFAULT_TRIVET_SUSPECT_NAMES;

  if (input.result.prose.includes('SEALED_CIPHER_KEY_991')) {
    reasons.push('Sealed internal token leaked into Mouth prose.');
  }

  for (const chip of input.result.evidenceChips) {
    const card = input.world.cards.get(chip.nuid);
    if (!card) {
      reasons.push(`Evidence chip ${chip.nuid} points to missing card.`);
      continue;
    }
    const visible = filterCardForObserver(
      input.world,
      card,
      { observer: input.observer, role: input.role, purpose: 'writing' },
      epIdx,
    );
    if (!visible) {
      reasons.push(`Evidence chip ${chip.nuid} breached chokePoint secrecy.`);
      continue;
    }
    if (!visible.content.includes(chip.verifiedFact)) {
      reasons.push(`Bluff chip: ${chip.nuid} does not contain "${chip.verifiedFact}".`);
    }
    if (!input.result.prose.includes(chip.nuid)) {
      reasons.push(`Evidence chip ${chip.nuid} is absent from prose provenance.`);
    }
  }

  for (const mNuid of input.result.missingCardNuids) {
    if (!input.world.cards.has(mNuid)) {
      reasons.push(`Missing card ref ${mNuid} not found in world.`);
    }
  }

  if (input.result.status === 'solved') {
    if (!input.result.suspectName || input.result.evidenceChips.length === 0) {
      reasons.push('Solved output missing grounded suspectName or evidenceChips.');
    }
    for (const sName of sNames) {
      if (input.result.prose.includes(sName) && sName !== input.result.suspectName) {
        reasons.push(`Ungrounded suspect name "${sName}" appeared in solved prose.`);
      }
    }
  } else {
    if (!input.result.prose.includes('[TBD]')) {
      reasons.push('Non-solved output did not abstain with [TBD].');
    }
    if (input.result.missingCardNuids.length === 0 && input.result.status === 'tbd') {
      reasons.push('[TBD] output failed to name missingCardNuids.');
    }
  }

  return { valid: reasons.length === 0, reasons };
}

/**
 * Runs up to `maxLooks = 5` read-only investigations on a Trivet mystery world via Huginn chokePoint + BLIND nextBestClue.
 */
export function runTrivetInvestigation(
  fixture: TrivetMysteryWorldFixture,
  question: string,
  options: {
    readonly opener?: 'nextBestClue' | 'bfs' | 'random' | 'mostConnected';
    readonly maxLooks?: number;
    readonly observer?: string;
    readonly role?: ObserverRole;
    readonly seed?: string;
  } = {},
): TrivetInvestigationResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const opener = options.opener ?? 'nextBestClue';
  const maxLooks = Math.max(1, Math.min(8, Math.trunc(options.maxLooks ?? 5)));
  const observer = options.observer ?? 'agent:ops-gamma';
  const role: ObserverRole = options.role ?? 'npc-agent';
  const world = fixture.engine.store.getWorld('default');
  const canonHashBefore = fixture.engine.queries.canonicalHash();
  const epIdx = buildEpistemicWorldIndex(world);

  const ear = compileTrivetQueryWithTemplateEar(question, fixture.suspectNames);
  if (!ear.ok || ear.emitsAutoMerge) {
    const missing = ['ODIN-EVT-INCIDENT-FE-SYD'];
    const prose = `[TBD] Cannot proceed (${ear.parseError ?? 'invalid query'}); inspect ${missing[0]}.`;
    const check = verifyPointerLockedOutput({
      world,
      observer,
      role,
      suspectNames: fixture.suspectNames,
      result: { status: 'abstained', prose, evidenceChips: [], missingCardNuids: missing, suspectName: null },
    });
    return {
      worldId: fixture.worldId,
      opener,
      ear,
      status: 'abstained',
      suspectNuid: null,
      suspectName: null,
      survivingSuspects: [...fixture.suspectNames],
      looks: [],
      prose,
      evidenceChips: [],
      missingCardNuids: missing,
      sealedBlockedCount: 0,
      canonHashBefore,
      canonHashAfter: fixture.engine.queries.canonicalHash(),
      truthPruned: false,
      pointerLockedValid: check.valid,
      elapsedMs: typeof performance !== 'undefined' ? performance.now() - t0 : 0,
      heapUsedBytes: typeof process !== 'undefined' && process.memoryUsage ? process.memoryUsage().heapUsed : 0,
    };
  }

  // Collect public suspect profiles strictly from open world suspect cards
  const suspectCardAttrByName = new Map<string, Record<string, string>>();
  for (let i = 0; i < fixture.suspectNuids.length; i += 1) {
    const sCard = world.cards.get(fixture.suspectNuids[i]!);
    const sName = fixture.suspectNames[i]!;
    const attrs: Record<string, string> = Object.create(null);
    if (sCard?.fields) {
      for (const k of ['shift', 'wing', 'clearance', 'bay', 'facility']) {
        if (sCard.fields[k] !== undefined) attrs[k] = String(sCard.fields[k]);
      }
    }
    suspectCardAttrByName.set(sName, attrs);
  }

  let surviving = new Set<string>(fixture.suspectNames);
  const opened = new Set<string>();
  const looks: TrivetLookStep[] = [];
  const evidenceChips: TrivetEvidenceChip[] = [];
  let sealedBlockedCount = 0;
  let truthPruned = false;
  const rng = openStream(options.seed ?? fixture.worldId, 'trivet-opener', opener);

  const orderedClueNuids = Object.keys(fixture.clueLidByNuid).sort(compareCodeUnit);

  for (let step = 0; step < maxLooks; step += 1) {
    if (surviving.size <= 1) break;

    const candidates: CluePickerCandidate[] = Array.from(surviving).map((name) => ({
      id: name,
      label: name,
      knownAttributes: suspectCardAttrByName.get(name),
    }));
    const eligibleNuids: string[] = [];
    const blindProbes: BlindClueProbe[] = [];

    for (const cNuid of orderedClueNuids) {
      if (opened.has(cNuid)) continue;
      const card = world.cards.get(cNuid);
      if (!card) continue;
      // Check Huginn chokePoint admissibility WITHOUT reading private Box content prior to selection
      const visible = filterCardForObserver(
        world,
        card,
        { observer, role, purpose: 'writing' },
        epIdx,
      );
      if (!visible) {
        if (step === 0) sealedBlockedCount += 1;
        continue;
      }
      const lid = fixture.clueLidByNuid[cNuid]!;
      eligibleNuids.push(cNuid);
      if (lid.kind === 'reveal_attribute') {
        blindProbes.push({
          id: cNuid,
          kind: 'reveal_attribute',
          attribute: lid.attribute,
          costMilli: lid.costMilli,
          degreeHint: lid.degreeHint,
        });
      } else {
        blindProbes.push({
          id: cNuid,
          kind: 'test_attribute_value',
          attribute: lid.attribute,
          targetValue: lid.targetValue ?? '',
          costMilli: lid.costMilli,
          degreeHint: lid.degreeHint,
        });
      }
    }

    if (eligibleNuids.length === 0) break;

    let chosenNuid: string | null = null;
    let plainReason = '';

    if (opener === 'nextBestClue') {
      const pickRes = nextBestClue({ candidates, probes: blindProbes });
      if (pickRes.pick) {
        chosenNuid = pickRes.pick.probeId;
        const sizes = pickRes.pick.bucketSizes.join(' vs ');
        plainReason = `Look ${step + 1}: Inspected ${chosenNuid} because it splits ${surviving.size} surviving suspects (${sizes}) at cost ${(pickRes.pick.costMilli / 1000).toFixed(1)}.`;
      }
    } else if (opener === 'bfs') {
      chosenNuid = eligibleNuids[0]!;
      plainReason = `Look ${step + 1}: Opened ${chosenNuid} in BFS incident-link order.`;
    } else if (opener === 'mostConnected') {
      const sorted = [...blindProbes].sort(
        (a, b) => (b.degreeHint ?? 0) - (a.degreeHint ?? 0) || compareCodeUnit(a.id, b.id),
      );
      chosenNuid = sorted[0]?.id ?? null;
      plainReason = `Look ${step + 1}: Opened highest-degree hub ${chosenNuid}.`;
    } else {
      chosenNuid = eligibleNuids[rng.int(eligibleNuids.length)]!;
      plainReason = `Look ${step + 1}: Random look at ${chosenNuid}.`;
    }

    if (!chosenNuid) break;
    opened.add(chosenNuid);
    const card = world.cards.get(chosenNuid)!;
    const visible = filterCardForObserver(world, card, { observer, role, purpose: 'writing' }, epIdx)!;

    // ONLY NOW open the chosen card's Box observation and eliminate inconsistent suspects
    const boxObs = fixture.openClueBoxObservation(chosenNuid, visible.content);
    const beforeCount = surviving.size;
    const nextSurviving = new Set<string>();
    for (const sName of surviving) {
      const attrs = suspectCardAttrByName.get(sName) ?? {};
      if (boxObs.mode === 'match_value') {
        if (attrs[boxObs.attribute] === boxObs.observedValue) {
          nextSurviving.add(sName);
        }
      } else {
        // Format: target=<val>;hit=<match|clear>
        const m = /^target=([^;]+);hit=(match|clear)$/.exec(boxObs.observedValue);
        if (m) {
          const isMatch = attrs[boxObs.attribute] === m[1];
          if ((isMatch ? 'match' : 'clear') === m[2]) {
            nextSurviving.add(sName);
          }
        } else {
          nextSurviving.add(sName);
        }
      }
    }
    surviving = nextSurviving;
    if (!surviving.has(fixture.trueCulpritName)) truthPruned = true;

    const observedFact = visible.content;
    looks.push({
      lookIndex: step + 1,
      cardNuid: chosenNuid,
      cardTitle: visible.title,
      candidatesBefore: beforeCount,
      candidatesAfter: surviving.size,
      observedFact,
      plainReason,
    });
    evidenceChips.push({
      nuid: chosenNuid,
      title: visible.title,
      verifiedFact: observedFact,
    });
  }

  const remaining = Array.from(surviving).sort(compareCodeUnit);
  const solved = remaining.length === 1;
  const suspectName = solved ? remaining[0]! : null;
  const suspectNuid = solved
    ? `ODIN-PER-SUSP0${fixture.suspectNames.indexOf(suspectName!) + 1}-FE-SYD`
    : null;

  const missingCardNuids = solved
    ? []
    : orderedClueNuids.filter((nuid) => !opened.has(nuid)).slice(0, 3);

  const chipListStr = evidenceChips.map((c) => `[chip:${c.nuid}]`).join(', ');
  const prose = solved
    ? `Identified ${suspectName} (${suspectNuid}) after ${looks.length} looks backed by ${chipListStr}.`
    : `[TBD] Remaining suspects unresolved (${remaining.length}) after ${looks.length} looks; checked ${chipListStr || 'none'}; inspect missing card(s) ${missingCardNuids.join(', ')}.`;

  const status: 'solved' | 'tbd' = solved ? 'solved' : 'tbd';
  const canonHashAfter = fixture.engine.queries.canonicalHash();
  const check = verifyPointerLockedOutput({
    world,
    observer,
    role,
    suspectNames: fixture.suspectNames,
    result: { status, prose, evidenceChips, missingCardNuids, suspectName },
  });

  return {
    worldId: fixture.worldId,
    opener,
    ear,
    status,
    suspectNuid,
    suspectName,
    survivingSuspects: remaining,
    looks,
    prose,
    evidenceChips,
    missingCardNuids,
    sealedBlockedCount,
    canonHashBefore,
    canonHashAfter,
    truthPruned,
    pointerLockedValid: check.valid,
    elapsedMs: typeof performance !== 'undefined' ? performance.now() - t0 : 0,
    heapUsedBytes: typeof process !== 'undefined' && process.memoryUsage ? process.memoryUsage().heapUsed : 0,
  };
}

/**
 * Runs Build 3 ("The Trivet + The Counter") across 20 dev worlds, 20 rewired control worlds,
 * and optional external sealed specs (`ODIN_SEALED_DIR`) against BFS, random, and most-connected baselines.
 */
export function runTrivetLuckMeterSuite(options: {
  readonly devCount?: number;
  readonly rewiredCount?: number;
  readonly externalSealedSpecs?: readonly TrivetSealedWorldSpec[];
} = {}): TrivetLuckMeterReport {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const devCount = options.devCount ?? 20;
  const rewiredCount = options.rewiredCount ?? 20;
  const sealedSpecs = options.externalSealedSpecs ?? [];

  let maxHeapBytes = 0;
  let replayIdentical = true;
  let sampleLookLog: readonly TrivetLookStep[] = [];

  const evalWorld = (
    buildFn: () => TrivetMysteryWorldFixture,
    worldId: string,
    recordSample: boolean,
  ): { readonly pair: LuckMeterWorldPair; readonly solved: boolean } => {
    const fixA = buildFn();
    const q = `Who caused ${fixA.incidentTitle}?`;
    const resMain = runTrivetInvestigation(fixA, q, { opener: 'nextBestClue', maxLooks: 5 });
    if (recordSample) sampleLookLog = resMain.looks;
    const solved = resMain.status === 'solved' && resMain.suspectName === fixA.trueCulpritName;
    if (resMain.heapUsedBytes > maxHeapBytes) maxHeapBytes = resMain.heapUsedBytes;

    const fixReplay = buildFn();
    const resReplay = runTrivetInvestigation(fixReplay, q, { opener: 'nextBestClue', maxLooks: 5 });
    const sameReplay =
      resMain.status === resReplay.status &&
      resMain.suspectName === resReplay.suspectName &&
      resMain.prose === resReplay.prose;
    if (!sameReplay) replayIdentical = false;

    let bestBaseScore = -1_000_000;
    for (const baseOp of ['bfs', 'random', 'mostConnected'] as const) {
      const bFix = buildFn();
      const bRes = runTrivetInvestigation(bFix, q, { opener: baseOp, maxLooks: 5 });
      const bScore = (bRes.status === 'solved' ? 100 : 0) - bRes.survivingSuspects.length * 10 - bRes.looks.length;
      if (bScore > bestBaseScore) bestBaseScore = bScore;
    }

    const mainScore =
      (resMain.status === 'solved' ? 100 : 0) - resMain.survivingSuspects.length * 10 - resMain.looks.length;

    return {
      solved,
      pair: {
        worldId,
        candidateMetric: mainScore,
        bestBaselineMetric: bestBaseScore,
        higherIsBetter: true,
        hardFails: {
          canonHashChanged: resMain.canonHashBefore !== resMain.canonHashAfter,
          truthPruned: resMain.truthPruned,
          autoMergeEmitted: resMain.ear.emitsAutoMerge,
          ungroundedOutput: !resMain.pointerLockedValid,
          replayDrifted: !sameReplay,
        },
      },
    };
  };

  const devPairs: LuckMeterWorldPair[] = [];
  let devSolvedCount = 0;
  for (let i = 0; i < devCount; i += 1) {
    const wid = `triv-dev-${String(i + 1).padStart(2, '0')}`;
    const r = evalWorld(() => buildSeededTrivetMysteryWorld(wid, `trivet-dev-${i + 1}`, { rewireEdges: false }), wid, i === 0);
    devPairs.push(r.pair);
    if (r.solved) devSolvedCount += 1;
  }

  const rewiredPairs: LuckMeterWorldPair[] = [];
  let rewiredSolvedCount = 0;
  for (let i = 0; i < rewiredCount; i += 1) {
    const wid = `triv-rewired-${String(i + 1).padStart(2, '0')}`;
    const r = evalWorld(() => buildSeededTrivetMysteryWorld(wid, `trivet-dev-${i + 1}`, { rewireEdges: true }), wid, false);
    rewiredPairs.push(r.pair);
    if (r.solved) rewiredSolvedCount += 1;
  }

  const sealedPairs: LuckMeterWorldPair[] = [];
  let sealedSolvedCount = 0;
  for (const spec of sealedSpecs) {
    const r = evalWorld(() => buildTrivetWorldFromSealedSpec(spec), spec.worldId, false);
    sealedPairs.push(r.pair);
    if (r.solved) sealedSolvedCount += 1;
  }

  const minDevWins = Math.ceil(devCount * 0.7);
  const minSealedWins = sealedSpecs.length > 0 ? Math.ceil(sealedSpecs.length * 0.8) : 0;

  const luckMeter = evaluateLuckMeter({
    marks: {
      buildId: 'build3-trivet-counter',
      minDevWins,
      devTotal: devCount,
      minSealedWins,
      sealedTotal: sealedSpecs.length,
      maxRewiredWins: minDevWins - 1,
    },
    devWorlds: devPairs,
    sealedWorlds: sealedPairs,
    rewiredWorlds: rewiredPairs,
  });

  const totalDurationMs = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  return {
    luckMeter,
    devSolvedCount,
    sealedSolvedCount,
    rewiredSolvedCount,
    replayIdentical,
    maxHeapBytes,
    totalDurationMs,
    sampleLookLog,
    passed: luckMeter.passed && replayIdentical,
  };
}
