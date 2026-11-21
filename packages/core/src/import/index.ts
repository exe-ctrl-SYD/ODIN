// @target: /packages/core/src/import/index.ts [new file] | @lang: typescript | @theory: Compiler Theory & Event Sourcing
// @intent: Provide the Yggdrasil Import Wizard's deterministic headless vault/markdown import planning (yggdrasil.plan / import.plan) and atomic pre-commit validation (yggdrasil.commit / import.commit) in core.

import { isCreatorActor } from '../authoring/index';
import { ALCHEMICAL_MARKS, NexusRegistry, resolveSigil } from '../cards/nuid';
import { classifyEntitySig } from '../cards/sigClassifier';
import {
  buildTemplateFieldMetaPatch,
  getDefaultTemplateForSig,
  getTemplateById,
  getTemplateFieldQuestions,
  isShadowTemplate,
  resolveTemplateField,
} from '../cards/templateRegistry';
import { isShadowFieldKey } from '../knowledge/huginn/chokePoint';
import type { CoreCardRecord, CoreLinkRecord, CoreWorldState } from '../persistence/store';

export const YGGDRASIL_WIZARD_ID = 'yggdrasil' as const;
export const YGGDRASIL_WIZARD_NAME = 'Yggdrasil' as const;

export interface ImportMarkdownInput {
  path?: string;
  title?: string;
  sig?: string;
  templateId?: string;
  nuid?: string;
  content: string;
}

export interface ImportCardInput extends Partial<CoreCardRecord> {
  title: string;
  nuid?: string;
  templateId?: string;
}

export interface ImportCollision {
  incomingTitle: string;
  incomingNuid: string;
  existingNuid: string;
  reason: 'nuid_match' | 'title_match' | 'retired_nuid' | 'alias_reserved' | 'duplicate_in_batch';
}

export interface ImportTbdGap {
  nuid: string;
  field: string;
  question?: string;
}

export interface ImportPlan {
  wizard: typeof YGGDRASIL_WIZARD_NAME;
  valid: boolean;
  cards: Array<Partial<CoreCardRecord> & { nuid: string; title: string }>;
  links: CoreLinkRecord[];
  collisions: ImportCollision[];
  proposedFields: Record<string, string[]>;
  tbdGaps: ImportTbdGap[];
  errors: string[];
}

export interface PlanVaultImportInput {
  actor: string;
  cards?: readonly ImportCardInput[];
  markdownFiles?: readonly ImportMarkdownInput[];
  links?: readonly CoreLinkRecord[];
  worldCode?: string;
  creatorCode?: string;
}

function toFieldKeySlug(sig: string, label: string): string {
  const clean = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${sig.toLowerCase()}_${clean}`;
}

function parseMarkdownToImportCard(doc: ImportMarkdownInput): ImportCardInput {
  const normalized = doc.content.replace(/\r\n/g, '\n');
  let title = doc.title?.trim() ?? '';
  let sig = doc.sig?.trim().toUpperCase() ?? '';
  let templateId = doc.templateId?.trim() ?? '';
  let nuid = doc.nuid?.trim().toUpperCase() ?? '';
  const tags: string[] = [];
  const fields: Record<string, unknown> = {};

  const fmMatch = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(normalized);
  const body = fmMatch ? normalized.slice(fmMatch[0].length) : normalized;
  if (fmMatch) {
    for (const line of fmMatch[1].split('\n')) {
      const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/.exec(line.trim());
      if (!m) continue;
      const key = m[1].trim().toLowerCase();
      const val = m[2].trim().replace(/^["']|["']$/g, '');
      if (key === 'title' || key === 'name') title ||= val;
      else if (key === 'sig' || key === 'type') sig ||= resolveSigil(val);
      else if (key === 'template' || key === 'template_id') templateId ||= val;
      else if (key === 'nexus_uid' || key === 'nuid') nuid ||= val.toUpperCase();
      else fields[key] = val;
    }
  }
  if (!sig && templateId) {
    const tpl = getTemplateById(templateId);
    if (tpl?.sig) sig = tpl.sig.toUpperCase();
  }

  for (const line of body.split('\n')) {
    const t = line.trim();
    const h1 = /^#\s+(.+)$/.exec(t);
    if (h1 && !title) {
      title = h1[1].trim();
      continue;
    }
    const decl = /^@([A-Z]{2,6}):\[([^\]]+)\](.*)$/.exec(t);
    if (decl) {
      if (!sig) sig = resolveSigil(decl[1]);
      if (!title) title = decl[2].trim();
      const uidM = /\buid\s*:\s*"([^"]+)"/.exec(decl[3]);
      if (uidM && !nuid) nuid = uidM[1].trim().toUpperCase();
      continue;
    }
    const fieldM = /^\*\s+\*\*([^*]+?):\*\*\s*(.*)$/.exec(t);
    if (fieldM) {
      const targetSig = sig || 'CHA';
      const rawLabel = fieldM[1].trim();
      const resolvedTplField = resolveTemplateField(templateId || targetSig, rawLabel);
      const fieldKey = resolvedTplField?.path ?? toFieldKeySlug(targetSig, rawLabel);
      fields[fieldKey] = fieldM[2].trim();
      continue;
    }
    for (const tm of t.matchAll(/(?:^|\s)(#[A-Za-z][A-Za-z0-9_/-]*)/g)) {
      if (!tags.includes(tm[1])) tags.push(tm[1]);
    }
  }

  if (!title) {
    title = doc.path ? doc.path.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '') : 'Untitled';
  }
  if (!sig) {
    const cls = classifyEntitySig({ title, path: doc.path, tags, body });
    sig = cls.sig;
    if (!templateId && cls.templateId) templateId = cls.templateId;
  } else if (!templateId) {
    templateId = getDefaultTemplateForSig(sig)?.id ?? '';
  }

  const fieldMeta = buildTemplateFieldMetaPatch(templateId || sig, fields);

  return {
    ...(nuid ? { nuid } : {}),
    ...(templateId ? { templateId } : {}),
    title,
    type: sig,
    sig,
    tags,
    content: body.trim(),
    fields,
    ...(fieldMeta ? { fieldMeta } : {}),
  };
}

export function planVaultImport(world: CoreWorldState, input: PlanVaultImportInput): ImportPlan {
  const worldCode = (input.worldCode ?? 'WLD').toUpperCase();
  const creatorCode = (input.creatorCode ?? 'SYD').toUpperCase();
  const registry = new NexusRegistry();
  const markSeq = world.settings.markSet.length > 0 ? world.settings.markSet : ALCHEMICAL_MARKS;
  registry.setWorldMarkSequence(worldCode, markSeq);

  for (const card of world.cards.values()) {
    try {
      registry.registerExplicit(card.nuid);
    } catch {
      /* ignore non-standard legacy IDs */
    }
  }
  for (const retired of world.settings.retiredNuids) {
    try {
      registry.registerExplicit(retired);
    } catch {
      /* ignore non-standard retired IDs */
    }
  }
  for (const aliasNuid of world.nuidAliases.keys()) {
    try {
      registry.registerExplicit(aliasNuid);
    } catch {
      /* ignore non-standard alias IDs */
    }
  }

  const rawItems: ImportCardInput[] = [
    ...(input.cards ?? []),
    ...(input.markdownFiles ?? []).map((md) => parseMarkdownToImportCard(md)),
  ];

  const cards: Array<Partial<CoreCardRecord> & { nuid: string; title: string }> = [];
  const collisions: ImportCollision[] = [];
  const proposedFields: Record<string, string[]> = {};
  const tbdGaps: ImportTbdGap[] = [];
  const errors: string[] = [];
  const seenBatchNuids = new Set<string>();
  const retiredSet = new Set(world.settings.retiredNuids.map((r) => r.toUpperCase()));
  const existingByTitle = new Map<string, CoreCardRecord>();
  for (const existing of world.cards.values()) {
    if (!existing.deleted) {
      existingByTitle.set(existing.title.trim().toLowerCase(), existing);
    }
  }

  for (const item of rawItems) {
    const title = String(item.title ?? '').trim();
    if (!title) {
      errors.push('Import item missing non-empty title');
      continue;
    }

    const sig = resolveSigil(item.sig ?? item.type ?? 'CHA');
    let nuid = item.nuid?.trim().toUpperCase() ?? '';
    if (!nuid) {
      nuid = registry.register(worldCode, sig, title, creatorCode);
    } else {
      try {
        registry.registerExplicit(nuid);
      } catch {
        /* allow custom NUIDs validated downstream */
      }
    }

    if (retiredSet.has(nuid)) {
      collisions.push({
        incomingTitle: title,
        incomingNuid: nuid,
        existingNuid: nuid,
        reason: 'retired_nuid',
      });
      errors.push(`Retired NUID "${nuid}" cannot be reused during import`);
    } else if (world.nuidAliases.has(nuid)) {
      collisions.push({
        incomingTitle: title,
        incomingNuid: nuid,
        existingNuid: world.nuidAliases.get(nuid)!.targetNuid,
        reason: 'alias_reserved',
      });
      errors.push(`Alias NUID "${nuid}" is reserved and cannot be reused`);
    } else if (seenBatchNuids.has(nuid)) {
      collisions.push({
        incomingTitle: title,
        incomingNuid: nuid,
        existingNuid: nuid,
        reason: 'duplicate_in_batch',
      });
      errors.push(`Duplicate NUID "${nuid}" inside import batch`);
    } else if (world.cards.has(nuid)) {
      collisions.push({
        incomingTitle: title,
        incomingNuid: nuid,
        existingNuid: nuid,
        reason: 'nuid_match',
      });
    } else {
      const titleHit = existingByTitle.get(title.toLowerCase());
      if (titleHit) {
        collisions.push({
          incomingTitle: title,
          incomingNuid: nuid,
          existingNuid: titleHit.nuid,
          reason: 'title_match',
        });
      }
    }

    seenBatchNuids.add(nuid);

    const fields = { ...(item.fields ?? {}) };
    const templateId = item.templateId ?? getDefaultTemplateForSig(sig)?.id;
    const fieldMeta = buildTemplateFieldMetaPatch(templateId ?? sig, fields, item.fieldMeta);
    if (!world.settings.shadowEnabled && !isCreatorActor(input.actor)) {
      if (
        sig === 'SEX' ||
        (templateId && isShadowTemplate(templateId)) ||
        Object.keys(fields).some((fk) => isShadowFieldKey(fk) || Boolean(fieldMeta?.[fk]?.shadow))
      ) {
        errors.push(`LS3136: World has not opted in to Shadow ("${nuid}")`);
      }
    }

    proposedFields[nuid] = Object.keys(fields).sort();
    for (const fk of proposedFields[nuid]) {
      const fv = fields[fk];
      if (typeof fv === 'string' && /^\[(?:TBD|To Be Determined)(?::\s*([^\]]*))?\]$/i.test(fv.trim())) {
        const inlineQ = /^\[(?:TBD|To Be Determined)(?::\s*([^\]]*))?\]$/i.exec(fv.trim())?.[1]?.trim();
        const q = inlineQ || getTemplateFieldQuestions(templateId ?? sig, fk)[0];
        tbdGaps.push({ nuid, field: fk, ...(q ? { question: q } : {}) });
      }
    }

    cards.push({
      ...item,
      ...(templateId ? { templateId } : {}),
      nuid,
      title,
      type: item.type ?? sig,
      sig,
      tags: item.tags ? [...item.tags] : [],
      content: item.content ?? '',
      fields,
      ...(fieldMeta ? { fieldMeta } : {}),
    });
  }

  const links = (input.links ?? []).map((l) => ({ ...l }));
  for (const link of links) {
    const srcKnown = seenBatchNuids.has(link.sourceNuid) || world.cards.has(link.sourceNuid);
    const tgtKnown = seenBatchNuids.has(link.targetNuid) || world.cards.has(link.targetNuid);
    if (!srcKnown || !tgtKnown) {
      errors.push(`Link "${link.id}" references missing endpoint ("${link.sourceNuid}" -> "${link.targetNuid}")`);
    }
  }

  return {
    wizard: YGGDRASIL_WIZARD_NAME,
    valid: errors.length === 0,
    cards,
    links,
    collisions,
    proposedFields,
    tbdGaps,
    errors,
  };
}

export function validateImportCommitAtomically(
  world: CoreWorldState,
  input: {
    actor: string;
    cards: readonly (Partial<CoreCardRecord> & { nuid: string; title: string })[];
    links?: readonly CoreLinkRecord[];
  },
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const seenNuids = new Set<string>();
  const retiredSet = new Set(world.settings.retiredNuids);

  for (const card of input.cards) {
    const nuid = String(card.nuid ?? '').trim();
    const title = String(card.title ?? '').trim();
    if (!nuid || !title) {
      errors.push('Import card missing non-empty nuid or title');
      continue;
    }
    if (retiredSet.has(nuid)) {
      errors.push(`NUID "${nuid}" is retired and cannot be reused`);
    }
    if (world.nuidAliases.has(nuid)) {
      errors.push(`NUID "${nuid}" is reserved by a profile alias and cannot be reallocated`);
    }
    if (seenNuids.has(nuid)) {
      errors.push(`Duplicate NUID "${nuid}" in import commit batch`);
    }
    seenNuids.add(nuid);

    const sig = resolveSigil(card.sig ?? card.type ?? 'CHA');
    if (!world.settings.shadowEnabled && !isCreatorActor(input.actor)) {
      if (
        sig === 'SEX' ||
        isShadowTemplate(card.templateId ?? '') ||
        Object.keys(card.fields ?? {}).some((fk) => isShadowFieldKey(fk) || Boolean(card.fieldMeta?.[fk]?.shadow))
      ) {
        errors.push(`LS3136: World has not opted in to Shadow ("${nuid}")`);
      }
    }
  }

  for (const link of input.links ?? []) {
    const srcKnown = seenNuids.has(link.sourceNuid) || world.cards.has(link.sourceNuid);
    const tgtKnown = seenNuids.has(link.targetNuid) || world.cards.has(link.targetNuid);
    if (!srcKnown || !tgtKnown) {
      errors.push(`Link "${link.id}" references missing endpoint ("${link.sourceNuid}" -> "${link.targetNuid}")`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export type YggdrasilMarkdownInput = ImportMarkdownInput;
export type YggdrasilCardInput = ImportCardInput;
export type YggdrasilCollision = ImportCollision;
export type YggdrasilTbdGap = ImportTbdGap;
export type YggdrasilImportPlan = ImportPlan;
export type PlanYggdrasilImportInput = PlanVaultImportInput;

export const planYggdrasilImport = planVaultImport;
export const validateYggdrasilCommitAtomically = validateImportCommitAtomically;
