// @target: /packages/core/src/cognition/cognitiveOntology.ts [new file] | @lang: typescript | @theory: Formal Ontologies & Data-Oriented Design
// @intent: Provide Odin's domain-general pack:core-cognitive (48 metacognitive, epistemic, causal, and relational primitives), optional domain packs, lazy legacy VTT pack adapter, and CSP/Rete bridges.

import { getAllTagSpecs, initializeTagVocabulary, type TagSpec } from '../tags/vocabulary';
import {
  reconcileElementCatalogReferences,
  registerRSPElements,
} from '../sim/rsp/elementCatalog';
import { DEFAULT_RSP_CHEMICAL_REACTIONS } from '../sim/rsp/rspKineticsEngine';
import type { RSPDomain, RSPElemenalFamily, RSPElementDef } from '../sim/rsp/types';
import type { CspConstraintDef } from './cspWfc';
import { EVERYDAY_CATEGORY_SCHEMA } from './everydayPack';
import type { LeanReteEngine } from './rete';

export type CognitivePrimitiveFamily = 'metacognitive' | 'epistemic' | 'causal' | 'relational';
export type CognitivePolarity = '+' | '-' | '0' | '+/-';

export interface CognitivePrimitiveDef {
  readonly id: string;
  readonly tag: string;
  readonly label: string;
  readonly family: CognitivePrimitiveFamily;
  readonly volatilityMilli: number;
  readonly bindingMilli: number;
  readonly activationEnergyMilli: number;
  readonly polarity: CognitivePolarity;
  readonly catalysts: readonly string[];
  readonly inhibitors: readonly string[];
  readonly counterparts: readonly string[];
  readonly conflicts: readonly string[];
  readonly requires: readonly string[];
  readonly implies: readonly string[];
  readonly description: string;
}

export type DomainPackId = 'general' | 'science' | 'world' | 'everyday' | 'blank';

export const GENERAL_CATEGORIES = [
  'Concept',
  'Person',
  'Place',
  'Organization',
  'Object',
  'Event',
  'Structure',
  'Process',
] as const;

export const GENERAL_CATEGORY_SCHEMA: DomainCategorySchema = {
  domainPack: 'general',
  categories: GENERAL_CATEGORIES,
  defaultCategory: 'Concept',
  defaultSig: 'CPT',
  categoryColors: {
    Concept: '#60a5fa',
    Person: '#f43f5e',
    Place: '#0ea5e9',
    Organization: '#a855f7',
    Object: '#eab308',
    Event: '#8b5cf6',
    Structure: '#10b981',
    Process: '#06b6d4',
  },
  sigToCategory: {
    CPT: 'Concept',
    LOR: 'Concept',
    REF: 'Concept',
    LAN: 'Concept',
    MOD: 'Concept',
    PRJ: 'Concept',
    SKL: 'Concept',
    LIX: 'Concept',
    RUNE: 'Concept',
    PER: 'Person',
    CHA: 'Person',
    NPC: 'Person',
    LNK: 'Person',
    LOC: 'Place',
    REG: 'Place',
    ECO: 'Place',
    WLD: 'Place',
    DST: 'Place',
    LMK: 'Place',
    INT: 'Place',
    SEC: 'Place',
    POI: 'Place',
    ORG: 'Organization',
    FAC: 'Organization',
    GLD: 'Organization',
    GOV: 'Organization',
    SOC: 'Organization',
    REL: 'Organization',
    CRM: 'Organization',
    ITM: 'Object',
    ARF: 'Object',
    VEH: 'Object',
    CUI: 'Object',
    EVN: 'Event',
    CHP: 'Event',
    SCN: 'Event',
    PHY: 'Structure',
    FLO: 'Structure',
    FAU: 'Structure',
    BIO: 'Process',
    TEC: 'Process',
    CND: 'Concept',
  },
  suppressedAutoSigs: [
    'FOE', 'BEI', 'DEI', 'MGS', 'SRC', 'SPL', 'FMG', 'IMA',
    'RPG', 'CLS', 'CMB', 'RUL', 'INV', 'SPD', 'QST', 'FET', 'MEC', 'ENC', 'TRP', 'PZL', 'TRS',
    'LTC', 'DIV', 'MYT', 'PRO', 'CPN', 'ADS', 'HEX', 'LHG', 'SPO', 'CVO', 'FTO', 'ITO', 'EDC', 'TCO', 'NST',
  ],
};

export const BLANK_CATEGORY_SCHEMA: DomainCategorySchema = {
  domainPack: 'blank',
  categories: ['Concept', 'Entity'] as const,
  defaultCategory: 'Concept',
  defaultSig: 'CPT',
  categoryColors: {
    Concept: '#60a5fa',
    Entity: '#94a3b8',
  },
  sigToCategory: {
    CPT: 'Concept',
    PER: 'Entity',
    CHA: 'Entity',
    LOC: 'Entity',
    ORG: 'Entity',
    ITM: 'Entity',
    EVN: 'Entity',
  },
  suppressedAutoSigs: [],
};

export const SCIENCE_CATEGORIES = [
  'Concept',
  'Structure',
  'Process',
  'Substance',
  'Condition',
  'Person',
  'Place',
  'Organization',
] as const;

export type ScienceCategory = (typeof SCIENCE_CATEGORIES)[number];

export const SCIENCE_CATEGORY_COLORS: Readonly<Record<string, string>> = {
  Concept: '#60a5fa',
  Structure: '#10b981',
  Process: '#06b6d4',
  Substance: '#eab308',
  Condition: '#f97316',
  Person: '#f43f5e',
  Place: '#0ea5e9',
  Organization: '#a855f7',
};

export interface DomainCategorySchema {
  readonly domainPack: DomainPackId;
  readonly categories: readonly string[];
  readonly defaultCategory: string;
  readonly defaultSig: string;
  readonly categoryColors: Readonly<Record<string, string>>;
  readonly sigToCategory: Readonly<Record<string, string>>;
  readonly suppressedAutoSigs: readonly string[];
}

export const SCIENCE_CATEGORY_SCHEMA: DomainCategorySchema = {
  domainPack: 'science',
  categories: SCIENCE_CATEGORIES,
  defaultCategory: 'Concept',
  defaultSig: 'CPT',
  categoryColors: SCIENCE_CATEGORY_COLORS,
  sigToCategory: {
    CPT: 'Concept',
    LOR: 'Concept',
    REF: 'Concept',
    LAN: 'Concept',
    MOD: 'Concept',
    PRJ: 'Concept',
    SKL: 'Concept',
    LIX: 'Concept',
    RUNE: 'Concept',
    PHY: 'Structure',
    FLO: 'Structure',
    FAU: 'Structure',
    RAC: 'Structure',
    BIO: 'Process',
    EVN: 'Process',
    TEC: 'Process',
    MEC: 'Process',
    BIA: 'Process',
    ITM: 'Substance',
    CUI: 'Substance',
    CND: 'Condition',
    AFL: 'Condition',
    PSY: 'Condition',
    PER: 'Person',
    CHA: 'Person',
    NPC: 'Person',
    LNK: 'Person',
    LOC: 'Place',
    REG: 'Place',
    ECO: 'Place',
    WLD: 'Place',
    DST: 'Place',
    LMK: 'Place',
    INT: 'Place',
    HEX: 'Place',
    ADS: 'Place',
    PLN: 'Place',
    SAT: 'Place',
    SYS: 'Place',
    SEC: 'Place',
    POI: 'Place',
    ORG: 'Organization',
    FAC: 'Organization',
    GLD: 'Organization',
    GOV: 'Organization',
    SOC: 'Organization',
    REL: 'Organization',
    CRM: 'Organization',
  },
  suppressedAutoSigs: [
    'CHA', 'NPC', 'FOE', 'BEI', 'DEI', 'FAU', 'FLO', 'RAC',
    'MGS', 'SRC', 'SPL', 'FMG', 'IMA', 'ARF',
    'RPG', 'CLS', 'CMB', 'RUL', 'INV', 'SPD', 'QST', 'FET', 'MEC', 'ENC', 'TRP', 'PZL', 'TRS',
    'VEH', 'LTC', 'DIV', 'MYT', 'PRO', 'CON', 'CPN', 'NAR', 'ARC', 'CHP', 'SCN',
    'CUI', 'FAS', 'ENT', 'ADS', 'HEX', 'LHG', 'SPO', 'CVO', 'FTO', 'ITO', 'EDC', 'TCO', 'NST', 'CAL',
    'SEX', 'BEH', 'LOR',
  ],
};

export function resolveDomainPack(hint?: {
  domainPack?: string | null;
  templateId?: string | null;
  subject?: string | null;
  sourceDoc?: string | null;
  sampleText?: string | null;
}): DomainPackId {
  const explicit = String(hint?.domainPack ?? '').trim().toLowerCase();
  if (explicit) {
    if (explicit === 'blank' || explicit === 'empty' || explicit === 'seedless' || explicit === 'pack:blank') {
      return 'blank';
    }
    if (
      explicit === 'general' ||
      explicit === 'literary' ||
      explicit === 'default' ||
      explicit === 'basic' ||
      explicit === 'minimal' ||
      explicit === 'prose' ||
      explicit === 'pack:general'
    ) {
      return 'general';
    }
    if (
      explicit === 'science' ||
      explicit === 'research' ||
      explicit === 'nonfiction' ||
      explicit === 'non-fiction' ||
      explicit === 'academic' ||
      explicit === 'textbook' ||
      explicit === 'medical' ||
      explicit === 'biology' ||
      explicit === 'pack:research-science'
    ) {
      return 'science';
    }
    if (
      explicit === 'world' ||
      explicit === 'worldbuilding' ||
      explicit === 'world-building' ||
      explicit === 'campaign' ||
      explicit === 'fiction' ||
      explicit === 'ttrpg' ||
      explicit === 'fantasy' ||
      explicit === 'pack:narrative-vtt'
    ) {
      return 'world';
    }
    if (
      explicit === 'everyday' ||
      explicit === 'personal' ||
      explicit === 'life' ||
      explicit === 'household' ||
      explicit === 'daily' ||
      explicit === 'home' ||
      explicit === 'pack:everyday'
    ) {
      return 'everyday';
    }
  }

  const tpl = String(hint?.templateId ?? '').trim().toLowerCase();
  if (tpl === 'general-research' || tpl === 'natural-sciences' || tpl === 'engineering-systems') {
    return 'science';
  }
  if (tpl === 'worldbuilding-canon' || tpl === 'culinary-craft') {
    return 'world';
  }
  if (tpl === 'everyday-life' || tpl === 'personal-assistant') {
    return 'everyday';
  }

  const probe = `${hint?.subject ?? ''} ${hint?.sourceDoc ?? ''}`.trim();
  if (
    /\b(?:science|anatomy|physiology|biology|psychology|medicine|medical|chemistry|physics|neuroscience|textbook|clinical|journal|ecology|botany|genetics|biochemistry|pathology|pharmacology|openstax)\b/i.test(
      probe,
    )
  ) {
    return 'science';
  }
  const sample = String(hint?.sampleText ?? '').slice(0, 6000);
  if (sample) {
    const sciHits = sample.match(/\b(?:anatomy|physiology|homeostasis|membrane|cellular|enzyme|neuron|artery|vein|ventricle|molecule|protein|experiment|hypothesis|myocardium|systole|diastole|mitral|pulmonary|aorta|atrium|tissue|organ|cortex|synapse|hormone|mitochondria|chromosome|figure\s+\d)\b/gi);
    if (sciHits && sciHits.length >= 3) {
      return 'science';
    }
  }
  return 'general';
}

export interface CognitiveOntologyPack {
  readonly packId: string;
  readonly name: string;
  readonly domain: string;
  readonly version: string;
  readonly categorySchema?: DomainCategorySchema;
  readonly primitives: readonly CognitivePrimitiveDef[];
}

export interface OntologyAuditReport {
  totalPrimitives: number;
  loadedPacks: string[];
  byFamily: Record<CognitivePrimitiveFamily, number>;
  brokenReferenceCount: number;
  brokenReferences: string[];
}

function normalizePrimitiveId(raw: string): string {
  return raw.replace(/^[#@]/, '').trim().toLowerCase();
}

function p(
  id: string,
  family: CognitivePrimitiveFamily,
  opts: {
    label?: string;
    vol: number;
    bind: number;
    ea: number;
    pol: CognitivePolarity;
    cat?: readonly string[];
    inh?: readonly string[];
    ctr?: readonly string[];
    conf?: readonly string[];
    req?: readonly string[];
    imp?: readonly string[];
    desc: string;
  },
): CognitivePrimitiveDef {
  return {
    id,
    tag: `#${id}`,
    label: opts.label ?? id.replace(/_/g, ' '),
    family,
    volatilityMilli: opts.vol,
    bindingMilli: opts.bind,
    activationEnergyMilli: opts.ea,
    polarity: opts.pol,
    catalysts: opts.cat ?? [],
    inhibitors: opts.inh ?? [],
    counterparts: opts.ctr ?? [],
    conflicts: opts.conf ?? [],
    requires: opts.req ?? [],
    implies: opts.imp ?? [],
    description: opts.desc,
  };
}

/**
 * Domain-general 48-primitive core ontology for Odin's Neuro-Cognitive Contextual LM.
 * Zero VTT/combat bloat; every cross-reference resolves strictly within the pack.
 */
export const CORE_COGNITIVE_PACK: CognitiveOntologyPack = {
  packId: 'pack:core-cognitive',
  name: 'Odin Core Cognitive Ontology',
  domain: 'general-cognition',
  version: '1.0.0',
  primitives: [
    // ── 1. METACOGNITIVE REGULATORS (12) ──────────────────────────────────────
    p('confidence', 'metacognitive', {
      vol: 80,
      bind: 820,
      ea: 350,
      pol: '+',
      cat: ['verified', 'corroborated', 'consensus'],
      inh: ['contradicted', 'falsified', 'ambiguous'],
      ctr: ['skepticism'],
      desc: 'Epistemic confidence consolidating stable belief and reducing unnecessary replanning.',
    }),
    p('skepticism', 'metacognitive', {
      vol: 120,
      bind: 760,
      ea: 450,
      pol: '-',
      cat: ['contradicted', 'ambiguous', 'stale', 'drift'],
      inh: ['verified', 'corroborated'],
      ctr: ['confidence'],
      desc: 'Critical scrutiny lowering trust in unverified claims and triggering Bayesian/CSP audits.',
    }),
    p('exploration', 'metacognitive', {
      vol: 180,
      bind: 550,
      ea: 300,
      pol: '+',
      cat: ['novelty', 'unobserved', 'ambiguous'],
      inh: ['urgency', 'saturated'],
      ctr: ['urgency', 'stagnation'],
      desc: 'Widens MCTS PUCT exploration constants and depth to discover non-obvious paths.',
    }),
    p('urgency', 'metacognitive', {
      vol: 260,
      bind: 450,
      ea: 200,
      pol: '-',
      cat: ['cascade', 'degraded', 'irreversible'],
      inh: ['exploration', 'recoverable'],
      ctr: ['exploration', 'rigor'],
      desc: 'Time-critical pressure suppressing low-priority [TBD] chatter and tightening rollout breadth.',
    }),
    p('commitment', 'metacognitive', {
      vol: 60,
      bind: 880,
      ea: 400,
      pol: '+',
      cat: ['verified', 'authoritative', 'aligned'],
      inh: ['contradicted', 'cognitive_load', 'contested'],
      ctr: ['cognitive_load'],
      desc: 'Anchors BDI intention persistence across minor utility noise.',
    }),
    p('cognitive_load', 'metacognitive', {
      vol: 220,
      bind: 480,
      ea: 250,
      pol: '-',
      cat: ['ambiguous', 'bottleneck', 'contested'],
      inh: ['isolated', 'verified'],
      ctr: ['commitment', 'confidence'],
      desc: 'Working-memory saturation shifting BDI to open-minded reconsideration and pruning noise.',
    }),
    p('rigor', 'metacognitive', {
      vol: 70,
      bind: 860,
      ea: 500,
      pol: '+',
      cat: ['skepticism', 'irreversible', 'invariant'],
      inh: ['velocity'],
      ctr: ['velocity', 'urgency'],
      desc: 'Deepens verification depth and tightens safety ceilings before promoting state diffs.',
    }),
    p('velocity', 'metacognitive', {
      vol: 240,
      bind: 400,
      ea: 220,
      pol: '-',
      cat: ['urgency', 'recoverable'],
      inh: ['rigor', 'risk_aversion'],
      ctr: ['rigor', 'risk_aversion'],
      desc: 'Prioritizes rapid execution when failures are recoverable and ambiguity is low.',
    }),
    p('novelty', 'metacognitive', {
      vol: 280,
      bind: 380,
      ea: 280,
      pol: '+/-',
      cat: ['unobserved', 'latent', 'drift'],
      inh: ['stagnation'],
      ctr: ['stagnation'],
      desc: 'Salience of unseen structure motivating broader search and episodic consolidation.',
    }),
    p('stagnation', 'metacognitive', {
      vol: 110,
      bind: 700,
      ea: 450,
      pol: '-',
      cat: ['blocks', 'bottleneck', 'feedback_loop'],
      inh: ['novelty', 'exploration'],
      ctr: ['novelty', 'exploration'],
      desc: 'Signals stalled progress or repeating cycles requiring method switch or exploration.',
    }),
    p('risk_aversion', 'metacognitive', {
      vol: 90,
      bind: 830,
      ea: 380,
      pol: '+',
      cat: ['irreversible', 'single_point_of_failure', 'cascade'],
      inh: ['recoverable', 'risk_appetite'],
      ctr: ['risk_appetite', 'velocity'],
      desc: 'Lowers tolerable Swarm risk ceilings when actions touch critical invariants.',
    }),
    p('risk_appetite', 'metacognitive', {
      vol: 210,
      bind: 420,
      ea: 420,
      pol: '-',
      cat: ['recoverable', 'exploration'],
      inh: ['risk_aversion', 'irreversible'],
      ctr: ['risk_aversion'],
      desc: 'Permits speculative exploration when rollback guarantees hold cleanly.',
    }),

    // ── 2. EPISTEMIC PRIMITIVES (12) ─────────────────────────────────────────
    p('verified', 'epistemic', {
      vol: 40,
      bind: 940,
      ea: 550,
      pol: '+',
      cat: ['corroborated', 'observed'],
      inh: ['contradicted', 'stale'],
      ctr: ['falsified', 'contradicted'],
      conf: ['falsified', 'contradicted', 'unobserved'],
      imp: ['observed'],
      desc: 'Deterministically checked or empirically validated claim.',
    }),
    p('corroborated', 'epistemic', {
      vol: 60,
      bind: 880,
      ea: 480,
      pol: '+',
      cat: ['observed', 'consensus'],
      inh: ['contested'],
      ctr: ['contradicted'],
      conf: ['falsified', 'unobserved'],
      imp: ['observed'],
      desc: 'Independently supported across multiple distinct evidence sources.',
    }),
    p('observed', 'epistemic', {
      vol: 90,
      bind: 800,
      ea: 250,
      pol: '+',
      inh: ['redacted'],
      ctr: ['unobserved'],
      conf: ['unobserved'],
      desc: 'Directly perceived through Huginn-cleared sensory or telemetry channels.',
    }),
    p('inferred', 'epistemic', {
      vol: 140,
      bind: 680,
      ea: 320,
      pol: '0',
      cat: ['observed'],
      inh: ['falsified'],
      ctr: ['observed'],
      desc: 'Derived indirectly via Bayesian, Rete, or deductive rule chaining.',
    }),
    p('assumed', 'epistemic', {
      vol: 190,
      bind: 520,
      ea: 220,
      pol: '-',
      inh: ['verified'],
      ctr: ['verified'],
      conf: ['verified', 'falsified'],
      desc: 'Unverified working assumption requiring provenance flagging.',
    }),
    p('contradicted', 'epistemic', {
      vol: 130,
      bind: 840,
      ea: 280,
      pol: '-',
      cat: ['drift', 'contested'],
      inh: ['corroborated'],
      ctr: ['verified', 'corroborated'],
      conf: ['verified', 'consensus'],
      desc: 'Conflicts with authoritative canon or mutually inconsistent observations.',
    }),
    p('stale', 'epistemic', {
      vol: 110,
      bind: 720,
      ea: 360,
      pol: '-',
      cat: ['drift', 'isolated'],
      inh: ['observed', 'verified'],
      ctr: ['observed'],
      desc: 'Previously observed belief not refreshed across recent world mutations.',
    }),
    p('unobserved', 'epistemic', {
      vol: 80,
      bind: 850,
      ea: 300,
      pol: '0',
      cat: ['redacted', 'asymmetric_info'],
      inh: ['observed', 'verified'],
      ctr: ['observed', 'verified'],
      conf: ['observed', 'verified', 'corroborated'],
      desc: 'Explicit [TBD] superposition state—never coerced to zero.',
    }),
    p('redacted', 'epistemic', {
      vol: 50,
      bind: 920,
      ea: 450,
      pol: '0',
      cat: ['controls'],
      ctr: ['observed'],
      imp: ['asymmetric_info'],
      desc: 'Masked by Huginn fail-closed epistemic visibility rules for the active observer.',
    }),
    p('falsified', 'epistemic', {
      vol: 50,
      bind: 930,
      ea: 400,
      pol: '-',
      cat: ['contradicted'],
      ctr: ['verified'],
      conf: ['verified', 'corroborated', 'assumed'],
      desc: 'Refuted by counterexample, constraint violation, or empirical observation.',
    }),
    p('ambiguous', 'epistemic', {
      vol: 170,
      bind: 600,
      ea: 260,
      pol: '+/-',
      cat: ['contested', 'asymmetric_info'],
      inh: ['verified'],
      ctr: ['authoritative'],
      desc: 'Supports multiple incompatible interpretations prior to WFC or VoI collapse.',
    }),
    p('authoritative', 'epistemic', {
      vol: 40,
      bind: 950,
      ea: 520,
      pol: '+',
      cat: ['verified', 'invariant'],
      inh: ['contradicted'],
      ctr: ['ambiguous'],
      desc: 'Anchored in hash-chained canon or creator-level ground truth.',
    }),

    // ── 3. CAUSAL & SYSTEMS DYNAMICS (12) ────────────────────────────────────
    p('bottleneck', 'causal', {
      vol: 130,
      bind: 780,
      ea: 350,
      pol: '-',
      cat: ['saturated', 'depends_on'],
      inh: ['isolated'],
      ctr: ['recoverable'],
      desc: 'Structural choke point constraining throughput or causal reachability.',
    }),
    p('cascade', 'causal', {
      vol: 250,
      bind: 650,
      ea: 260,
      pol: '-',
      cat: ['depends_on', 'degraded', 'saturated'],
      inh: ['isolated'],
      ctr: ['isolated'],
      conf: ['isolated'],
      desc: 'Propagating multi-hop ripple across dependent components.',
    }),
    p('feedback_loop', 'causal', {
      vol: 140,
      bind: 800,
      ea: 380,
      pol: '+/-',
      cat: ['depends_on', 'cascade'],
      inh: ['isolated'],
      desc: 'Cyclic causal path amplifying or damping state changes over ticks.',
    }),
    p('single_point_of_failure', 'causal', {
      vol: 90,
      bind: 880,
      ea: 420,
      pol: '-',
      cat: ['depends_on', 'bottleneck'],
      inh: ['recoverable'],
      imp: ['risk_aversion'],
      desc: 'Critical hub whose loss disconnects downstream topology.',
    }),
    p('degraded', 'causal', {
      vol: 180,
      bind: 640,
      ea: 240,
      pol: '-',
      cat: ['saturated', 'cascade', 'drift'],
      inh: ['recoverable'],
      desc: 'Operating below nominal thresholds with elevated fault probability.',
    }),
    p('saturated', 'causal', {
      vol: 210,
      bind: 580,
      ea: 280,
      pol: '-',
      cat: ['bottleneck', 'cognitive_load'],
      inh: ['isolated'],
      desc: 'Resource, queue, or context capacity at full load.',
    }),
    p('isolated', 'causal', {
      vol: 100,
      bind: 820,
      ea: 400,
      pol: '+',
      inh: ['cascade'],
      ctr: ['cascade'],
      conf: ['cascade'],
      desc: 'Contained boundary blocking blast radius propagation across subgraphs.',
    }),
    p('latent', 'causal', {
      vol: 70,
      bind: 860,
      ea: 620,
      pol: '0',
      cat: ['drift', 'cascade'],
      inh: ['observed'],
      desc: 'Dormant causal precondition awaiting a catalyst to manifest.',
    }),
    p('irreversible', 'causal', {
      vol: 40,
      bind: 960,
      ea: 580,
      pol: '-',
      ctr: ['recoverable'],
      conf: ['recoverable'],
      imp: ['risk_aversion'],
      desc: 'Mutation that cannot be undone cleanly via batch rollback.',
    }),
    p('recoverable', 'causal', {
      vol: 120,
      bind: 760,
      ea: 300,
      pol: '+',
      cat: ['isolated'],
      ctr: ['irreversible'],
      conf: ['irreversible'],
      desc: 'State mutation bounded by checkpoint/undo guarantees.',
    }),
    p('invariant', 'causal', {
      vol: 30,
      bind: 980,
      ea: 650,
      pol: '+',
      cat: ['authoritative', 'verified'],
      inh: ['drift'],
      ctr: ['drift'],
      desc: 'Hard structural rule enforced across CSP/Swarm verification gates.',
    }),
    p('drift', 'causal', {
      vol: 160,
      bind: 710,
      ea: 320,
      pol: '-',
      cat: ['stale', 'degraded'],
      inh: ['invariant', 'verified'],
      ctr: ['invariant'],
      desc: 'Gradual divergence between believed/modeled state and canon.',
    }),

    // ── 4. RELATIONAL & AGENCY (12) ──────────────────────────────────────────
    p('depends_on', 'relational', {
      vol: 60,
      bind: 880,
      ea: 300,
      pol: '0',
      cat: ['cascade', 'bottleneck'],
      desc: 'Directed operational or epistemic dependency between entities.',
    }),
    p('controls', 'relational', {
      vol: 70,
      bind: 860,
      ea: 400,
      pol: '+',
      cat: ['authoritative', 'accountable'],
      desc: 'Authority to mutate state or gate access over a target.',
    }),
    p('blocks', 'relational', {
      vol: 140,
      bind: 760,
      ea: 320,
      pol: '-',
      cat: ['contested', 'bottleneck'],
      inh: ['consensus'],
      desc: 'Precondition or adversarial lock preventing downstream execution.',
    }),
    p('trusts', 'relational', {
      vol: 80,
      bind: 840,
      ea: 450,
      pol: '+',
      cat: ['corroborated', 'aligned'],
      inh: ['distrusts', 'contradicted'],
      ctr: ['distrusts'],
      conf: ['distrusts', 'adversarial'],
      desc: 'Accepts testimony and delegated plans without mandatory re-verification.',
    }),
    p('distrusts', 'relational', {
      vol: 110,
      bind: 820,
      ea: 350,
      pol: '-',
      cat: ['contradicted', 'asymmetric_info', 'skepticism'],
      inh: ['trusts', 'verified'],
      ctr: ['trusts'],
      conf: ['trusts', 'aligned'],
      desc: 'Requires independent verification and restricts information sharing.',
    }),
    p('aligned', 'relational', {
      vol: 80,
      bind: 840,
      ea: 400,
      pol: '+',
      cat: ['consensus', 'trusts'],
      ctr: ['adversarial'],
      conf: ['adversarial', 'distrusts'],
      desc: 'Shared utility objectives enabling cooperative multi-agent decomposition.',
    }),
    p('adversarial', 'relational', {
      vol: 150,
      bind: 790,
      ea: 300,
      pol: '-',
      cat: ['distrusts', 'contested', 'asymmetric_info'],
      ctr: ['aligned'],
      conf: ['aligned', 'consensus'],
      desc: 'Opposing incentives requiring ISMCTS secrecy and defensive constraints.',
    }),
    p('delegated', 'relational', {
      vol: 120,
      bind: 720,
      ea: 280,
      pol: '0',
      req: ['accountable'],
      desc: 'Subtask or execution lease handed to a specialist agent or KS.',
    }),
    p('accountable', 'relational', {
      vol: 60,
      bind: 890,
      ea: 420,
      pol: '+',
      cat: ['controls', 'authoritative'],
      desc: 'Clear ownership and audit provenance for a state transition.',
    }),
    p('asymmetric_info', 'relational', {
      vol: 110,
      bind: 810,
      ea: 340,
      pol: '+/-',
      cat: ['redacted', 'unobserved'],
      inh: ['consensus'],
      desc: 'Divergent Huginn epistemic access across interacting observers.',
    }),
    p('contested', 'relational', {
      vol: 180,
      bind: 680,
      ea: 290,
      pol: '-',
      cat: ['contradicted', 'ambiguous'],
      inh: ['consensus'],
      ctr: ['consensus'],
      conf: ['consensus'],
      desc: 'Competing blackboard hypotheses or unresolved conflict.',
    }),
    p('consensus', 'relational', {
      vol: 90,
      bind: 850,
      ea: 480,
      pol: '+',
      cat: ['corroborated', 'aligned'],
      inh: ['contested', 'contradicted'],
      ctr: ['contested'],
      conf: ['contested', 'adversarial'],
      desc: 'Converged agreement across independent knowledge sources.',
    }),
  ],
};

export const ENGINEERING_OPS_PACK: CognitiveOntologyPack = {
  packId: 'pack:engineering-ops',
  name: 'Engineering & Incident Ops Pack',
  domain: 'engineering-ops',
  version: '1.0.0',
  primitives: [
    p('outage', 'causal', {
      vol: 260,
      bind: 600,
      ea: 180,
      pol: '-',
      cat: ['cascade', 'degraded'],
      inh: ['canary_healthy'],
      conf: ['canary_healthy'],
      imp: ['urgency', 'degraded'],
      desc: 'Active production availability failure.',
    }),
    p('canary_healthy', 'epistemic', {
      vol: 140,
      bind: 760,
      ea: 320,
      pol: '+',
      cat: ['verified', 'observed'],
      inh: ['outage', 'degraded'],
      conf: ['outage'],
      imp: ['observed'],
      desc: 'Canary deployment passes automated health probes.',
    }),
    p('rollback_ready', 'causal', {
      vol: 80,
      bind: 880,
      ea: 300,
      pol: '+',
      cat: ['recoverable', 'isolated'],
      imp: ['recoverable'],
      desc: 'Verified snapshot or traffic-shift path exists for instant revert.',
    }),
    p('schema_drift', 'causal', {
      vol: 120,
      bind: 790,
      ea: 340,
      pol: '-',
      cat: ['drift', 'contradicted'],
      imp: ['drift'],
      desc: 'Divergence between deployed schema and canonical contract.',
    }),
    p('quorum_lost', 'causal', {
      vol: 220,
      bind: 720,
      ea: 240,
      pol: '-',
      cat: ['blocks', 'contested'],
      inh: ['consensus'],
      conf: ['consensus'],
      imp: ['blocks'],
      desc: 'Cluster consensus lost among replicas.',
    }),
    p('rate_limited', 'causal', {
      vol: 300,
      bind: 450,
      ea: 200,
      pol: '-',
      cat: ['saturated', 'bottleneck'],
      imp: ['saturated'],
      desc: 'Throughput throttled by backpressure limits.',
    }),
    p('secret_exposed', 'epistemic', {
      vol: 60,
      bind: 960,
      ea: 150,
      pol: '-',
      cat: ['redacted', 'irreversible'],
      imp: ['irreversible', 'risk_aversion'],
      desc: 'Sensitive credential escaped its Huginn clearance boundary.',
    }),
    p('sla_breach', 'causal', {
      vol: 180,
      bind: 780,
      ea: 220,
      pol: '-',
      cat: ['outage', 'urgency'],
      imp: ['urgency'],
      desc: 'Service reliability dropped below contractual threshold.',
    }),
  ],
};

export const RESEARCH_SCIENCE_PACK: CognitiveOntologyPack = {
  packId: 'pack:research-science',
  name: 'Scientific & Research Synthesis Pack',
  domain: 'research-science',
  version: '1.0.0',
  categorySchema: SCIENCE_CATEGORY_SCHEMA,
  primitives: [
    p('hypothesis', 'epistemic', {
      vol: 140,
      bind: 680,
      ea: 300,
      pol: '0',
      cat: ['inferred', 'novelty'],
      imp: ['inferred'],
      desc: 'Falsifiable candidate explanation under investigation.',
    }),
    p('replicated', 'epistemic', {
      vol: 50,
      bind: 940,
      ea: 520,
      pol: '+',
      cat: ['corroborated', 'verified'],
      conf: ['falsified', 'confounded'],
      imp: ['corroborated', 'verified'],
      desc: 'Experimental finding reproduced across independent trials.',
    }),
    p('confounded', 'causal', {
      vol: 110,
      bind: 800,
      ea: 340,
      pol: '-',
      cat: ['ambiguous', 'skepticism'],
      conf: ['replicated'],
      imp: ['ambiguous', 'skepticism'],
      desc: 'Uncontrolled latent variable distorting causal attribution.',
    }),
    p('underpowered', 'epistemic', {
      vol: 120,
      bind: 740,
      ea: 360,
      pol: '-',
      cat: ['unobserved', 'ambiguous'],
      imp: ['skepticism'],
      desc: 'Insufficient sample size to separate signal from variance.',
    }),
    p('peer_reviewed', 'epistemic', {
      vol: 60,
      bind: 890,
      ea: 480,
      pol: '+',
      cat: ['corroborated', 'consensus'],
      imp: ['corroborated'],
      desc: 'Evaluated by independent reviewers against methodological rigor.',
    }),
    p('anomaly_detected', 'epistemic', {
      vol: 210,
      bind: 620,
      ea: 240,
      pol: '+/-',
      cat: ['novelty', 'exploration'],
      imp: ['novelty'],
      desc: 'Statistically unexpected pattern diverging from baseline predictions.',
    }),
    p('ablation_passed', 'epistemic', {
      vol: 70,
      bind: 880,
      ea: 420,
      pol: '+',
      cat: ['verified', 'rigor'],
      imp: ['verified'],
      desc: 'Mechanism isolate confirmed causal contribution via component ablation.',
    }),
    p('baseline_beaten', 'epistemic', {
      vol: 130,
      bind: 750,
      ea: 380,
      pol: '+',
      cat: ['ablation_passed', 'replicated'],
      desc: 'Measured evaluation strictly exceeds control baseline.',
    }),
  ],
};

function mapLegacyFamily(spec: TagSpec): CognitivePrimitiveFamily {
  if (spec.family === 'story') return 'metacognitive';
  if (spec.family === 'logic') return 'causal';
  return 'relational';
}

/**
 * Lazy opt-in adapter that materializes the legacy 3,058-tag VTT/LoreEngine corpus ONLY when requested.
 */
export function createLegacyNarrativeVttPackAdapter(
  options: { limit?: number } = {},
): CognitiveOntologyPack {
  initializeTagVocabulary();
  const specs = getAllTagSpecs();
  const slice = options.limit && options.limit > 0 ? specs.slice(0, options.limit) : specs;
  const includedIds = new Set(slice.map((s) => normalizePrimitiveId(s.key)));

  const filterRefs = (refs: readonly string[] | undefined): string[] => {
    if (!refs || refs.length === 0) return [];
    const out: string[] = [];
    for (const r of refs) {
      const id = normalizePrimitiveId(r);
      if (includedIds.has(id)) out.push(id);
    }
    return out;
  };

  const primitives: CognitivePrimitiveDef[] = slice.map((spec) => {
    const id = normalizePrimitiveId(spec.key);
    const rsp = spec.family === 'story' ? spec.rsp : undefined;
    return {
      id,
      tag: `#${id}`,
      label: spec.name,
      family: mapLegacyFamily(spec),
      volatilityMilli: rsp ? Math.round(rsp.volatility * 1000) : 120,
      bindingMilli: rsp ? Math.round(rsp.binding * 1000) : 700,
      activationEnergyMilli: rsp ? Math.round(rsp.activationEnergy * 1000) : 400,
      polarity: rsp ? rsp.polarity : '0',
      catalysts: filterRefs(rsp?.catalysts),
      inhibitors: filterRefs(rsp?.inhibitors),
      counterparts: filterRefs(rsp?.counterparts),
      conflicts: filterRefs(spec.relations.conflicts),
      requires: filterRefs(spec.relations.requires),
      implies: filterRefs(spec.relations.implies),
      description: spec.description,
    };
  });

  return {
    packId: 'pack:narrative-vtt',
    name: 'Legacy Narrative & VTT Taxonomy Pack',
    domain: 'narrative-vtt',
    version: '1.0.0',
    primitives,
  };
}

export class CognitiveOntologyRegistry {
  private readonly idToIdx = new Map<string, number>();
  private readonly defs: CognitivePrimitiveDef[] = [];
  private readonly loadedPacks: string[] = [];
  private readonly packs: CognitiveOntologyPack[] = [];

  public constructor(
    options: {
      includeCorePack?: boolean;
      extraPacks?: readonly CognitiveOntologyPack[];
    } = {},
  ) {
    if (options.includeCorePack !== false) {
      this.registerPack(CORE_COGNITIVE_PACK);
    }
    for (const pack of options.extraPacks ?? []) {
      this.registerPack(pack);
    }
  }

  public registerPrimitive(def: CognitivePrimitiveDef): number {
    const normId = normalizePrimitiveId(def.id);
    const normalized: CognitivePrimitiveDef = {
      ...def,
      id: normId,
      tag: `#${normId}`,
      catalysts: def.catalysts.map(normalizePrimitiveId),
      inhibitors: def.inhibitors.map(normalizePrimitiveId),
      counterparts: def.counterparts.map(normalizePrimitiveId),
      conflicts: def.conflicts.map(normalizePrimitiveId),
      requires: def.requires.map(normalizePrimitiveId),
      implies: def.implies.map(normalizePrimitiveId),
    };
    const existing = this.idToIdx.get(normId);
    if (existing !== undefined) {
      this.defs[existing] = normalized;
      return existing;
    }
    const idx = this.defs.length;
    this.idToIdx.set(normId, idx);
    this.defs.push(normalized);
    return idx;
  }

  public registerPack(pack: CognitiveOntologyPack): void {
    if (!this.loadedPacks.includes(pack.packId)) {
      this.loadedPacks.push(pack.packId);
      this.packs.push(pack);
    }
    for (const prim of pack.primitives) {
      this.registerPrimitive(prim);
    }
  }

  public getCategorySchema(domainPack?: DomainPackId): DomainCategorySchema | undefined {
    if (domainPack === 'general') return GENERAL_CATEGORY_SCHEMA;
    if (domainPack === 'everyday') return EVERYDAY_CATEGORY_SCHEMA;
    if (domainPack === 'blank') return BLANK_CATEGORY_SCHEMA;
    for (const pack of this.packs) {
      if (!pack.categorySchema) continue;
      if (!domainPack || pack.categorySchema.domainPack === domainPack) {
        return pack.categorySchema;
      }
    }
    return undefined;
  }

  public getIndex(idOrTag: string): number {
    return this.idToIdx.get(normalizePrimitiveId(idOrTag)) ?? -1;
  }

  public getByIndex(idx: number): CognitivePrimitiveDef | undefined {
    return idx >= 0 && idx < this.defs.length ? this.defs[idx] : undefined;
  }

  public getById(idOrTag: string): CognitivePrimitiveDef | undefined {
    const idx = this.getIndex(idOrTag);
    return idx >= 0 ? this.defs[idx] : undefined;
  }

  public get count(): number {
    return this.defs.length;
  }

  public listPrimitives(): readonly CognitivePrimitiveDef[] {
    return this.defs;
  }

  public listPackIds(): readonly string[] {
    return this.loadedPacks;
  }

  public auditOntology(): OntologyAuditReport {
    const byFamily: Record<CognitivePrimitiveFamily, number> = {
      metacognitive: 0,
      epistemic: 0,
      causal: 0,
      relational: 0,
    };
    const brokenReferences: string[] = [];

    const checkList = (ownerId: string, field: string, refs: readonly string[]) => {
      for (const r of refs) {
        if (!this.idToIdx.has(r)) {
          brokenReferences.push(`${ownerId}.${field} -> ${r}`);
        }
      }
    };

    for (const def of this.defs) {
      byFamily[def.family] += 1;
      checkList(def.id, 'catalysts', def.catalysts);
      checkList(def.id, 'inhibitors', def.inhibitors);
      checkList(def.id, 'counterparts', def.counterparts);
      checkList(def.id, 'conflicts', def.conflicts);
      checkList(def.id, 'requires', def.requires);
      checkList(def.id, 'implies', def.implies);
    }

    return {
      totalPrimitives: this.defs.length,
      loadedPacks: [...this.loadedPacks],
      byFamily,
      brokenReferenceCount: brokenReferences.length,
      brokenReferences,
    };
  }
}

/**
 * Compiles ontology `conflicts` and `requires` relations directly into bitset CSP constraints
 * across variable domains so WFC never collapses contradictory tag assignments.
 */
export function compileOntologyCspConstraints(
  registry: CognitiveOntologyRegistry,
  slotVariables: readonly string[],
  domainBySlot: Record<string, readonly string[]>,
): CspConstraintDef[] {
  const constraints: CspConstraintDef[] = [];

  for (let i = 0; i < slotVariables.length; i += 1) {
    const vA = slotVariables[i];
    const domA = domainBySlot[vA] ?? [];
    for (let j = i + 1; j < slotVariables.length; j += 1) {
      const vB = slotVariables[j];
      const domB = domainBySlot[vB] ?? [];
      const forbidden: Array<readonly [string, string]> = [];
      const allowed: Array<readonly [string, string]> = [];
      let hasRequires = false;

      for (const valA of domA) {
        const defA = registry.getById(valA);
        const normA = normalizePrimitiveId(valA);
        for (const valB of domB) {
          const defB = registry.getById(valB);
          const normB = normalizePrimitiveId(valB);
          const isConflict =
            Boolean(defA?.conflicts.includes(normB)) || Boolean(defB?.conflicts.includes(normA));
          if (isConflict) {
            forbidden.push([valA, valB]);
          }
          if (defA && defA.requires.length > 0) {
            const reqInB = defA.requires.some((r) => domB.some((b) => normalizePrimitiveId(b) === r));
            if (reqInB) {
              hasRequires = true;
              if (defA.requires.includes(normB) && !isConflict) {
                allowed.push([valA, valB]);
              }
            } else if (!isConflict) {
              allowed.push([valA, valB]);
            }
          } else if (!isConflict) {
            allowed.push([valA, valB]);
          }
        }
      }

      if (forbidden.length > 0) {
        constraints.push({ kind: 'forbidden_pairs', left: vA, right: vB, pairs: forbidden });
      }
      if (hasRequires && allowed.length > 0) {
        constraints.push({ kind: 'allowed_pairs', left: vA, right: vB, pairs: allowed });
      }
    }
  }

  return constraints;
}

/**
 * Registers ontology `implies` derivations and `conflicts` alerts as incremental LeanReteEngine rules.
 */
export function compileOntologyReteRules(
  registry: CognitiveOntologyRegistry,
  rete: LeanReteEngine,
): number {
  let added = 0;
  const seenConflicts = new Set<string>();

  for (const def of registry.listPrimitives()) {
    for (const impliedId of def.implies) {
      rete.addRule({
        id: `ont:imply:${def.id}:${impliedId}`,
        salience: 700,
        target: 'rule',
        payloadId: `imply:${impliedId}`,
        conditions: [{ key: `tag:${def.id}`, op: 'eq', value: true }],
      });
      added += 1;
    }

    for (const conflictId of def.conflicts) {
      const a = def.id < conflictId ? def.id : conflictId;
      const b = def.id < conflictId ? conflictId : def.id;
      const pairKey = `${a}:${b}`;
      if (seenConflicts.has(pairKey)) continue;
      seenConflicts.add(pairKey);

      rete.addRule({
        id: `ont:conflict:${pairKey}`,
        salience: 950,
        target: 'rule',
        payloadId: `conflict:${pairKey}`,
        conditions: [
          { key: `tag:${a}`, op: 'eq', value: true },
          { key: `tag:${b}`, op: 'eq', value: true },
        ],
      });
      added += 1;
    }
  }

  return added;
}

let DEFAULT_ONTOLOGY_REGISTRY: CognitiveOntologyRegistry | null = null;

/**
 * Returns Odin's singleton runtime CognitiveOntologyRegistry (single source of truth).
 */
export function getDefaultCognitiveOntologyRegistry(): CognitiveOntologyRegistry {
  if (!DEFAULT_ONTOLOGY_REGISTRY) {
    DEFAULT_ONTOLOGY_REGISTRY = new CognitiveOntologyRegistry({ includeCorePack: true });
  }
  return DEFAULT_ONTOLOGY_REGISTRY;
}

function mapOntologyFamilyToRspDomain(family: CognitivePrimitiveFamily): RSPDomain {
  switch (family) {
    case 'metacognitive':
      return 'CharacterDriver';
    case 'epistemic':
      return 'RevelationType';
    case 'causal':
      return 'PlotMechanic';
    case 'relational':
      return 'RelationalDynamic';
  }
}

function mapOntologyFamilyToRspFamily(family: CognitivePrimitiveFamily): RSPElemenalFamily {
  switch (family) {
    case 'metacognitive':
      return 'DenseMineral';
    case 'epistemic':
      return 'Solvent';
    case 'causal':
      return 'Volatile';
    case 'relational':
      return 'Binder';
  }
}

/**
 * Projects primitives from `CognitiveOntologyRegistry` into `RSP_ELEMENT_MAP`
 * and reconciles all dangling references across element links and default reactions.
 */
export function syncOntologyToRspCatalog(
  registry: CognitiveOntologyRegistry = getDefaultCognitiveOntologyRegistry(),
): { syncedPrimitives: number; reconciledRefs: number } {
  const projected: RSPElementDef[] = registry.listPrimitives().map((def) => ({
    id: `elem-${def.id}`,
    tag: def.tag,
    name: def.label,
    domain: mapOntologyFamilyToRspDomain(def.family),
    family: mapOntologyFamilyToRspFamily(def.family),
    defaultVolatility: Math.max(0, Math.min(1, def.volatilityMilli / 1000)),
    defaultBinding: Math.max(0, Math.min(1, def.bindingMilli / 1000)),
    valence: def.polarity === '-' ? -1 : 1,
    polarity: def.polarity,
    activationEnergy: Math.max(0, Math.min(1, def.activationEnergyMilli / 1000)),
    catalysts: def.catalysts.map((c) => `#${c}`),
    inhibitors: def.inhibitors.map((i) => `#${i}`),
    counterparts: def.counterparts.map((cp) => `#${cp}`),
    sensoryDescriptors: [],
  }));
  registerRSPElements(projected);

  const rxTags: string[] = [];
  for (const rule of DEFAULT_RSP_CHEMICAL_REACTIONS) {
    for (const r of rule.reactants) rxTags.push(r.tag);
    for (const pr of rule.products) rxTags.push(pr.tag);
    for (const c of rule.catalysts ?? []) rxTags.push(c);
    for (const i of rule.inhibitors ?? []) rxTags.push(i);
  }
  const reconciledRefs = reconcileElementCatalogReferences(rxTags);
  return { syncedPrimitives: projected.length, reconciledRefs };
}
