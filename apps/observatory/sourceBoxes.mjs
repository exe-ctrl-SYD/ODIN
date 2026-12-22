// @target: /apps/observatory/sourceBoxes.mjs [new file] | @lang: javascript | @theory: Hierarchical Containment & Provenance Indexing
// @intent: Card-native Source Box (REF) & Passage Card (SEC) materialization, on-demand source boxing for flat vaults, and configurable autonomy/LM backboard settings inside world.settings.

export const DEFAULT_AUTONOMY_SETTINGS = {
  autoCommitAssertedMilli: 600,
  autoCommitProvisionalMilli: 350,
  passiveLmEnabled: true,
  passiveLmCapPerTask: 25,
  maxIdleSlicesPerTask: 12,
  crossBoxBridgesEnabled: true,
  autoRunTasks: false,
  maxQuietPasses: 3,
  taskWorkerCooldownMs: 5000,
};

function clampInt(val, min, max, fallback) {
  const n = Math.trunc(Number(val));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

export function getAutonomySettings(world) {
  const raw = world?.settings?.odinAutonomy ?? {};
  const asserted = clampInt(raw.autoCommitAssertedMilli, 100, 1000, DEFAULT_AUTONOMY_SETTINGS.autoCommitAssertedMilli);
  const provisional = clampInt(
    raw.autoCommitProvisionalMilli,
    50,
    asserted,
    Math.min(asserted, DEFAULT_AUTONOMY_SETTINGS.autoCommitProvisionalMilli),
  );
  return {
    autoCommitAssertedMilli: asserted,
    autoCommitProvisionalMilli: provisional,
    passiveLmEnabled: raw.passiveLmEnabled !== false,
    passiveLmCapPerTask: clampInt(raw.passiveLmCapPerTask, 0, 200, DEFAULT_AUTONOMY_SETTINGS.passiveLmCapPerTask),
    maxIdleSlicesPerTask: clampInt(raw.maxIdleSlicesPerTask, 1, 100, DEFAULT_AUTONOMY_SETTINGS.maxIdleSlicesPerTask),
    crossBoxBridgesEnabled: raw.crossBoxBridgesEnabled !== false,
    autoRunTasks: raw.autoRunTasks === true,
    maxQuietPasses: clampInt(raw.maxQuietPasses, 1, 12, DEFAULT_AUTONOMY_SETTINGS.maxQuietPasses),
    taskWorkerCooldownMs: clampInt(raw.taskWorkerCooldownMs, 5000, 300_000, DEFAULT_AUTONOMY_SETTINGS.taskWorkerCooldownMs),
  };
}

export function updateAutonomySettings(world, patch = {}) {
  const cur = getAutonomySettings(world);
  const next = {
    ...cur,
    ...(patch.autoCommitAssertedMilli !== undefined ? { autoCommitAssertedMilli: patch.autoCommitAssertedMilli } : {}),
    ...(patch.autoCommitProvisionalMilli !== undefined ? { autoCommitProvisionalMilli: patch.autoCommitProvisionalMilli } : {}),
    ...(patch.passiveLmEnabled !== undefined ? { passiveLmEnabled: Boolean(patch.passiveLmEnabled) } : {}),
    ...(patch.passiveLmCapPerTask !== undefined ? { passiveLmCapPerTask: patch.passiveLmCapPerTask } : {}),
    ...(patch.maxIdleSlicesPerTask !== undefined ? { maxIdleSlicesPerTask: patch.maxIdleSlicesPerTask } : {}),
    ...(patch.crossBoxBridgesEnabled !== undefined ? { crossBoxBridgesEnabled: Boolean(patch.crossBoxBridgesEnabled) } : {}),
    ...(patch.autoRunTasks !== undefined ? { autoRunTasks: patch.autoRunTasks === true } : {}),
    ...(patch.maxQuietPasses !== undefined ? { maxQuietPasses: patch.maxQuietPasses } : {}),
    ...(patch.taskWorkerCooldownMs !== undefined ? { taskWorkerCooldownMs: patch.taskWorkerCooldownMs } : {}),
  };
  if (world?.settings) {
    world.settings.odinAutonomy = getAutonomySettings({ settings: { odinAutonomy: next } });
  }
  return world?.settings?.odinAutonomy ?? next;
}

export function normalizeSourceMatchKey(raw) {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .replace(/_s\b/g, 's')
    .replace(/['’]s\b/g, 's')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function formatSourceDisplayTitle(sourceDoc) {
  const base = String(sourceDoc ?? 'Source').replace(/\.[a-z0-9]{1,5}$/i, '').trim() || 'Source';
  return base
    .replace(/_s_/g, "'s ")
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Single-pass indexOf splitter (no whole-doc split/match arrays, safe for 96 MB heap).
 * Splits on explicit form feeds, horizontal rules, markdown headings, or bounded paragraph breaks.
 */
export function splitDocumentIntoPassages(
  rawText,
  { maxPassageChars = 2200, minPassageChars = 180, maxPassages = 1200 } = {},
) {
  const text = String(rawText ?? '');
  const len = text.length;
  if (!len) return [];
  const effectiveMaxPassageChars =
    len > maxPassageChars * maxPassages
      ? Math.max(maxPassageChars, Math.ceil(len / Math.max(1, maxPassages - 4)))
      : maxPassageChars;

  const passages = [];
  let buf = '';
  let chunkStart = -1;
  let headingHint = '';
  let pos = 0;

  const flush = (endPos) => {
    const trimmed = buf.trim();
    if (!trimmed) {
      buf = '';
      chunkStart = -1;
      headingHint = '';
      return;
    }
    const idx = passages.length + 1;
    const title = headingHint ? headingHint.slice(0, 52) : `Section ${idx}`;
    passages.push({
      index: idx,
      title,
      content: trimmed,
      start: Math.max(0, chunkStart),
      end: Math.max(Math.max(0, chunkStart), endPos),
    });
    buf = '';
    chunkStart = -1;
    headingHint = '';
  };

  while (pos < len && passages.length < maxPassages) {
    let nl = text.indexOf('\n', pos);
    if (nl < 0) nl = len;
    const rawLine = text.slice(pos, nl);
    const trimmedLine = rawLine.replace(/\r$/, '').trim();
    const hasFormFeed = rawLine.includes('\f');
    const isRule = /^(?:---+|===+|\*\*\*+)$/.test(trimmedLine);
    const isHeading = /^#{1,4}\s+\S/.test(trimmedLine) || /^(?:page|chapter|section|part)\s+[0-9ivxlcdm]+\b/i.test(trimmedLine);

    if (hasFormFeed || isRule || (isHeading && buf.trim().length >= minPassageChars)) {
      flush(pos);
    }

    if (isHeading && !headingHint) {
      headingHint = trimmedLine.replace(/^#+\s*/, '');
    }

    const cleanLine = rawLine.replace(/\f/g, '').replace(/\r$/, '');
    if (cleanLine.trim()) {
      if (chunkStart < 0) chunkStart = pos;
      buf = buf ? `${buf}\n${cleanLine}` : cleanLine;
    } else if (buf.length >= effectiveMaxPassageChars * 0.72) {
      flush(nl);
    } else if (buf) {
      buf += '\n';
    }

    if (buf.length >= effectiveMaxPassageChars) {
      flush(nl);
    }
    pos = nl + 1;
  }

  if (buf.trim() && passages.length < maxPassages) {
    flush(len);
  }
  return passages;
}

export function findSourceBoxCard(world, sourceDoc) {
  const target = String(sourceDoc ?? '').trim();
  const norm = normalizeSourceMatchKey(target);
  for (const c of world.cards.values()) {
    if (!c || c.deleted) continue;
    if (c.sig !== 'REF' || !Array.isArray(c.tags) || !c.tags.includes('source-box')) continue;
    const doc = String(c.fields?.source_doc ?? '');
    if (doc === target || (norm && normalizeSourceMatchKey(doc) === norm)) {
      return c;
    }
  }
  return null;
}

export function ensureSourceBoxCard(
  engine,
  world,
  sourceDoc,
  { actor = 'creator:odin', batchId, rootAnchorNuid, allocateNextNuid, makeUniqueLinkId, hasDuplicateLink },
) {
  const existing = findSourceBoxCard(world, sourceDoc);
  if (existing) {
    return { nuid: existing.nuid, created: false, card: existing };
  }
  const title = formatSourceDisplayTitle(sourceDoc);
  const nuid = allocateNextNuid(world, 'ODIN', 'REF', `src ${title}`, 'SYD');
  engine.commands.card.create({
    actor,
    batchId,
    mode: 'discovery',
    card: {
      nuid,
      title,
      sig: 'REF',
      type: 'REF',
      parentPlaceNuid: rootAnchorNuid,
      tags: ['source-box', 'ingested-source'],
      content: `Top-level Source Box containing passages and entities ingested from "${sourceDoc}".`,
      fields: {
        source_doc: String(sourceDoc),
        source_docs: String(sourceDoc),
        status: 'asserted',
        confidence_milli: '950',
      },
    },
  });
  if (rootAnchorNuid && world.cards.has(rootAnchorNuid) && !hasDuplicateLink(world, rootAnchorNuid, nuid, 'contains', 'forward', 'compositional')) {
    engine.commands.link.create({
      actor,
      batchId,
      mode: 'discovery',
      link: {
        id: makeUniqueLinkId('lnk-box'),
        sourceNuid: rootAnchorNuid,
        targetNuid: nuid,
        relationshipType: 'contains',
        direction: 'forward',
        axis: 'compositional',
        isBidirectional: false,
      },
    });
  }
  return { nuid, created: true, card: world.cards.get(nuid) };
}

export function materializePassageCardsForSource(
  engine,
  world,
  rawText,
  sourceDoc,
  sourceBoxNuid,
  { actor = 'creator:odin', batchId, allocateNextNuid, makeUniqueLinkId, hasDuplicateLink },
) {
  const segments = splitDocumentIntoPassages(rawText);
  const created = [];
  let prevNuid = null;

  for (const seg of segments) {
    const label = `${formatSourceDisplayTitle(sourceDoc)} - ${seg.title}`;
    const nuid = allocateNextNuid(world, 'ODIN', 'SEC', `${sourceDoc} s${seg.index}`, 'SYD');
    engine.commands.card.create({
      actor,
      batchId,
      mode: 'discovery',
      card: {
        nuid,
        title: label,
        sig: 'SEC',
        type: 'SEC',
        parentPlaceNuid: sourceBoxNuid,
        tags: ['ingested', 'passage', 'source-section'],
        content: seg.content,
        fields: {
          source_doc: String(sourceDoc),
          source_docs: String(sourceDoc),
          section_index: String(seg.index),
          source_start: String(seg.start),
          source_end: String(seg.end),
          status: 'asserted',
          confidence_milli: '920',
        },
      },
    });
    if (!hasDuplicateLink(world, nuid, sourceBoxNuid, 'part_of', 'forward', 'compositional')) {
      engine.commands.link.create({
        actor,
        batchId,
        mode: 'discovery',
        link: {
          id: makeUniqueLinkId('lnk-sec'),
          sourceNuid: nuid,
          targetNuid: sourceBoxNuid,
          relationshipType: 'part_of',
          direction: 'forward',
          axis: 'compositional',
          isBidirectional: false,
        },
      });
    }
    if (prevNuid && !hasDuplicateLink(world, prevNuid, nuid, 'next_section', 'forward', 'causal')) {
      engine.commands.link.create({
        actor,
        batchId,
        mode: 'discovery',
        link: {
          id: makeUniqueLinkId('lnk-seq'),
          sourceNuid: prevNuid,
          targetNuid: nuid,
          relationshipType: 'next_section',
          direction: 'forward',
          axis: 'causal',
          isBidirectional: false,
        },
      });
    }
    prevNuid = nuid;
    created.push({ nuid, index: seg.index, contentLower: seg.content.toLowerCase() });
  }
  return created;
}

export function linkPassagesToMentionedEntities(
  engine,
  world,
  passageRecords,
  entityNuids,
  { actor = 'creator:odin', batchId, makeUniqueLinkId, hasDuplicateLink },
) {
  if (!passageRecords.length || !entityNuids.length) return 0;
  const entities = [];
  for (const id of entityNuids) {
    const c = world.cards.get(id);
    if (!c || c.deleted) continue;
    const surfaces = [];
    const titleLow = String(c.title ?? '').trim().toLowerCase();
    if (titleLow.length >= 3) surfaces.push(titleLow);
    const rawAliases = String(c.fields?.aliases ?? '');
    if (rawAliases) {
      for (const a of rawAliases.split('|')) {
        const al = a.trim().toLowerCase();
        if (al.length >= 3 && !surfaces.includes(al)) surfaces.push(al);
      }
    }
    if (surfaces.length > 0) {
      const salience = Number(c.fields?.confidence_milli ?? 500) + (c.sig === 'PER' || c.sig === 'CHA' ? 150 : 0);
      entities.push({ nuid: c.nuid, surfaces, salience });
    }
  }
  entities.sort((a, b) => b.salience - a.salience);

  let linked = 0;
  for (const p of passageRecords) {
    let perPassage = 0;
    for (const ent of entities) {
      if (perPassage >= 24) break;
      let matched = false;
      for (const surface of ent.surfaces) {
        const idx = p.contentLower.indexOf(surface);
        if (idx < 0) continue;
        const before = idx > 0 ? p.contentLower[idx - 1] : ' ';
        const after = idx + surface.length < p.contentLower.length ? p.contentLower[idx + surface.length] : ' ';
        if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) {
          matched = true;
          break;
        }
      }
      if (!matched) continue;
      if (!hasDuplicateLink(world, p.nuid, ent.nuid, 'mentions', 'forward', 'associative')) {
        engine.commands.link.create({
          actor,
          batchId,
          mode: 'discovery',
          link: {
            id: makeUniqueLinkId('lnk-ment'),
            sourceNuid: p.nuid,
            targetNuid: ent.nuid,
            relationshipType: 'mentions',
            direction: 'forward',
            axis: 'associative',
            isBidirectional: false,
            weightMilli: 850,
          },
        });
        linked += 1;
        perPassage += 1;
      }
    }
  }
  return linked;
}

/**
 * Boxes existing unboxed flat cards by fields.source_doc under one undoable batchId.
 */
export function organizeVaultBySource(
  engine,
  world,
  {
    actor = 'creator:odin',
    rootAnchorNuid,
    allocateNextNuid,
    makeUniqueLinkId,
    hasDuplicateLink,
    isSystemProtectedCard,
    isLexicalConceptCard,
  },
) {
  const byDoc = new Map();
  for (const card of world.cards.values()) {
    if (!card || card.deleted) continue;
    if (isSystemProtectedCard(card) || isLexicalConceptCard(card)) continue;
    if (card.sig === 'PRJ' || (card.sig === 'REF' && card.tags?.includes('source-box'))) continue;
    if (card.tags?.includes('odin-task')) continue;
    if (card.parentPlaceNuid && card.parentPlaceNuid !== rootAnchorNuid) continue;

    const doc = String(card.fields?.source_doc ?? '').trim();
    if (!doc) continue;
    const list = byDoc.get(doc) ?? [];
    list.push(card);
    byDoc.set(doc, list);
  }

  if (byDoc.size === 0) {
    return { batchId: null, boxesCreated: 0, boxesReused: 0, cardsBoxed: 0, sources: [] };
  }

  const batchId = `organize-sources-${Date.now().toString(36)}`;
  let boxesCreated = 0;
  let boxesReused = 0;
  let cardsBoxed = 0;
  const sources = [];

  for (const [doc, cards] of byDoc.entries()) {
    const box = ensureSourceBoxCard(engine, world, doc, {
      actor,
      batchId,
      rootAnchorNuid,
      allocateNextNuid,
      makeUniqueLinkId,
      hasDuplicateLink,
    });
    if (box.created) boxesCreated += 1;
    else boxesReused += 1;

    for (const c of cards) {
      engine.commands.card.update({
        actor,
        batchId,
        mode: 'discovery',
        nuid: c.nuid,
        patch: { parentPlaceNuid: box.nuid },
        replaceFields: false,
      });
      if (!hasDuplicateLink(world, c.nuid, box.nuid, 'part_of', 'forward', 'compositional')) {
        engine.commands.link.create({
          actor,
          batchId,
          mode: 'discovery',
          link: {
            id: makeUniqueLinkId('lnk-box-part'),
            sourceNuid: c.nuid,
            targetNuid: box.nuid,
            relationshipType: 'part_of',
            direction: 'forward',
            axis: 'compositional',
            isBidirectional: false,
          },
        });
      }
      cardsBoxed += 1;
    }
    sources.push({ sourceDoc: doc, boxNuid: box.nuid, cardCount: cards.length, created: box.created });
  }

  return { batchId, boxesCreated, boxesReused, cardsBoxed, sources };
}

export function listSourceBoxes(world) {
  const boxes = new Map();
  for (const c of world.cards.values()) {
    if (!c || c.deleted) continue;
    if (c.sig === 'REF' && Array.isArray(c.tags) && c.tags.includes('source-box')) {
      boxes.set(c.nuid, {
        nuid: c.nuid,
        title: c.title,
        sourceDoc: String(c.fields?.source_doc ?? ''),
        childCount: 0,
        passageCount: 0,
        entityCount: 0,
      });
    }
  }
  for (const c of world.cards.values()) {
    if (!c || c.deleted || !c.parentPlaceNuid) continue;
    const b = boxes.get(c.parentPlaceNuid);
    if (!b) continue;
    b.childCount += 1;
    if (c.sig === 'SEC' || c.sig === 'CHP') b.passageCount += 1;
    else b.entityCount += 1;
  }
  return Array.from(boxes.values());
}

/**
 * Matches a goal or query string to Source Box NUIDs and/or raw source_doc labels present in the vault.
 */
export function resolveScopedSourcesFromText(world, text) {
  const normText = ` ${normalizeSourceMatchKey(text)} `;
  if (!normText.trim()) return { boxNuids: [], sourceDocs: [] };

  const boxNuids = [];
  const docSet = new Set();

  for (const box of listSourceBoxes(world)) {
    const keyDoc = normalizeSourceMatchKey(box.sourceDoc);
    const keyTitle = normalizeSourceMatchKey(box.title);
    if ((keyDoc.length >= 3 && normText.includes(` ${keyDoc} `)) || (keyTitle.length >= 3 && normText.includes(` ${keyTitle} `))) {
      boxNuids.push(box.nuid);
      if (box.sourceDoc) docSet.add(box.sourceDoc);
    }
  }

  // Also check unboxed source_doc values in existing flat vaults (e.g. legacy ingests before boxing).
  for (const c of world.cards.values()) {
    if (!c || c.deleted) continue;
    const doc = String(c.fields?.source_doc ?? '').trim();
    if (!doc) continue;
    const keyDoc = normalizeSourceMatchKey(doc);
    if (keyDoc.length >= 4 && normText.includes(` ${keyDoc} `)) {
      docSet.add(doc);
    }
  }

  return { boxNuids, sourceDocs: Array.from(docSet) };
}
