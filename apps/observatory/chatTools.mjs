// @target: /apps/observatory/chatTools.mjs | @lang: javascript | @theory: Cognitive Architecture & Agent Tool Dispatch
// @intent: Expose Odin's Huginn, Mimir, Whispers, Norn, Valkyrie, Op Catalogue, and Sleep Cycle tools to /api/chat under Heimdall visibility and undoable batchId invariants.

import {
  executeCatalogueOp,
  filterCardForObserver,
  isCardHeimdallBoundaryRestricted,
} from '../../packages/core/dist/index.js';

const CREATOR_ONLY_CHAT_TOOLS = new Set([
  'whisper_scan',
  'mimir_create_card',
  'mimir_create_link',
  'mimir_undo',
  'valkyrie_fork',
  'concept_proposals',
  'concept_apply',
  'concept_dismiss',
  'sleep_step',
  'organize_sources',
  'task_create',
  'task_step',
  'task_status',
  'task_control',
]);

export async function executeChatTool(toolIntent, ctx) {
  const {
    state,
    world,
    observer = 'creator:odin',
    role = 'creator',
    getActiveParsedWhispers,
    findCardByRef,
    allocateNextNuid,
    makeUniqueLinkId,
    normalizeEdgeDirection,
    normalizeContainmentAxis,
    planNornLearning,
    runValkyrieFork,
    runSingleSleepCycleStep,
    harvestWhispersFromText,
    VALKYRIE_ROSTER,
    syncWorldAndPersist,
    persistPersonalVault,
    recordTrace,
    getFocalNuid,
    conceptOps,
    taskOps,
    sourceOps,
    loopback,
  } = ctx;

  const sub = toolIntent?.subIntent;
  const actingForCreator = role === 'creator';

  if (!actingForCreator && CREATOR_ONLY_CHAT_TOOLS.has(sub)) {
    return {
      ok: false,
      tool: sub,
      mutated: false,
      summary: `Creator role required for chat tool "${sub}".`,
      data: { forbidden: true },
    };
  }

  if (sub === 'learning_agenda') {
    const allWhispers = getActiveParsedWhispers();
    const whispers = actingForCreator
      ? allWhispers
      : allWhispers.filter((w) => {
          if (w.source === 'ymir' || w.kind === 'ymir_proposal') return false;
          if (!w.targetNuid) return true;
          const card = world.cards.get(w.targetNuid);
          if (!card) return false;
          return Boolean(
            filterCardForObserver(world, card, { observer, role, actingForCreator: false }) &&
            !isCardHeimdallBoundaryRestricted(world, card),
          );
        });
    if (whispers.length === 0) {
      return {
        ok: true,
        tool: 'learning_agenda',
        mutated: false,
        summary: 'My learning agenda (whisper queue) is currently empty — no pending gaps or unknown terms right now.',
        data: { totalPending: 0, items: [] },
      };
    }
    const items = whispers.slice(0, 8).map((w) => {
      const term = String(w.term || w.targetNuid || w.id || 'item').replace(/^whisper:lex:/, '');
      const cleanQuestion = String(w.question || w.message || '')
        .replace(/\bCONCEPT:([a-z0-9_]+)\.\d+\b/gi, (_m, l) => l.replace(/_/g, ' '))
        .trim();
      return {
        id: w.id,
        kind: w.kind,
        term,
        question: cleanQuestion,
      };
    });
    const lines = items.map((it, idx) => `${idx + 1}. "${it.term}" — ${it.question}`);
    const more = whispers.length > items.length ? `\n(+${whispers.length - items.length} more queued)` : '';
    return {
      ok: true,
      tool: 'learning_agenda',
      mutated: false,
      summary: `I have ${whispers.length} pending item(s) in my learning agenda:\n${lines.join('\n')}${more}`,
      data: { totalPending: whispers.length, items },
    };
  }

  if (sub === 'whisper_scan') {
    let added = 0;
    const visibleCards = state.engine.queries.card.list({ worldId: 'default', observer, role, actingForCreator: role === 'creator' });
    for (const c of visibleCards.slice(0, 40)) {
      if (!c || c.deleted || c.nuid.startsWith('CONCEPT:')) continue;
      if (c.content) {
        const res = harvestWhispersFromText(c.content, { targetNuid: c.nuid, maxNew: 3, observer });
        added += res.length;
      }
    }
    if (added > 0) persistPersonalVault();
    const whispers = getActiveParsedWhispers();
    recordTrace('Odin Chat Tool', 'whisper_scan', `Scanned vault gaps: +${added} new, ${whispers.length} active.`);
    return {
      ok: true,
      tool: 'whisper_scan',
      mutated: added > 0,
      summary: `Scanned vault cards for knowledge gaps: found ${added} new whisper(s), ${whispers.length} total pending in queue.`,
      data: {
        added,
        totalPending: whispers.length,
        topTerms: whispers.slice(0, 6).map((w) => w.term || w.targetNuid || w.id),
      },
    };
  }

  if (sub === 'huginn_parents') {
    const targetName = String(toolIntent.target ?? '').trim();
    const rawCard = targetName ? findCardByRef(world, targetName) : null;
    const actingForCreator = role === 'creator';
    const card = rawCard ? state.engine.queries.card.get({ nuid: rawCard.nuid, observer, role, actingForCreator }) : null;
    if (!card) {
      return {
        ok: false,
        tool: 'huginn_parents',
        mutated: false,
        summary: `Huginn could not find a visible card matching "${targetName}".`,
      };
    }
    const visibleSet = new Set(
      state.engine.queries.card.list({ worldId: 'default', observer, role, actingForCreator }).map((c) => c.nuid),
    );
    const incoming = [];
    const outgoing = [];
    for (const l of world.links) {
      if (l.isSecret && !actingForCreator) continue;
      if (!visibleSet.has(l.sourceNuid) || !visibleSet.has(l.targetNuid)) continue;
      if (l.targetNuid === card.nuid) {
        const other = world.cards.get(l.sourceNuid);
        if (other && !other.deleted) {
          incoming.push({ title: other.title, nuid: other.nuid, rel: l.relationshipType, axis: l.axis });
        }
      } else if (l.sourceNuid === card.nuid) {
        const other = world.cards.get(l.targetNuid);
        if (other && !other.deleted) {
          outgoing.push({ title: other.title, nuid: other.nuid, rel: l.relationshipType, axis: l.axis });
        }
      }
    }
    const parts = [];
    if (incoming.length > 0) {
      parts.push(`Incoming (${incoming.length}): ${incoming.slice(0, 8).map((x) => `${x.title} >>${x.rel}>> ${card.title}`).join('; ')}`);
    }
    if (outgoing.length > 0) {
      parts.push(`Outgoing (${outgoing.length}): ${outgoing.slice(0, 8).map((x) => `${card.title} >>${x.rel}>> ${x.title}`).join('; ')}`);
    }
    return {
      ok: true,
      tool: 'huginn_parents',
      mutated: false,
      summary:
        parts.length > 0
          ? `Huginn connections for "${card.title}":\n${parts.join('\n')}`
          : `Huginn found "${card.title}", and it currently has no visible links.`,
      data: { cardNuid: card.nuid, title: card.title, incoming, outgoing },
    };
  }

  if (sub === 'huginn_path') {
    const fromName = String(toolIntent.from ?? '').trim();
    const toName = String(toolIntent.to ?? '').trim();
    const actingForCreator = role === 'creator';
    const rawFrom = fromName ? findCardByRef(world, fromName) : null;
    const rawTo = toName ? findCardByRef(world, toName) : null;
    const fromCard = rawFrom ? state.engine.queries.card.get({ nuid: rawFrom.nuid, observer, role, actingForCreator }) : null;
    const toCard = rawTo ? state.engine.queries.card.get({ nuid: rawTo.nuid, observer, role, actingForCreator }) : null;
    if (!fromCard || !toCard) {
      return {
        ok: false,
        tool: 'huginn_path',
        mutated: false,
        summary: `Huginn could not find both visible endpoints ("${fromName}" -> "${toName}").`,
      };
    }
    if (fromCard.nuid === toCard.nuid) {
      return {
        ok: true,
        tool: 'huginn_path',
        mutated: false,
        summary: `"${fromCard.title}" and "${toCard.title}" resolve to the same node.`,
        data: { hops: 0, path: [fromCard.title] },
      };
    }

    const visibleSet = new Set(
      state.engine.queries.card.list({ worldId: 'default', observer, role, actingForCreator }).map((c) => c.nuid),
    );
    const adj = new Map();
    for (const l of world.links) {
      if (l.isSecret && !actingForCreator) continue;
      if (!visibleSet.has(l.sourceNuid) || !visibleSet.has(l.targetNuid)) continue;
      const fwd = adj.get(l.sourceNuid) ?? [];
      fwd.push({ next: l.targetNuid, rel: l.relationshipType || 'related_to', dir: 'forward' });
      adj.set(l.sourceNuid, fwd);
      const rev = adj.get(l.targetNuid) ?? [];
      rev.push({ next: l.sourceNuid, rel: l.relationshipType || 'related_to', dir: 'reverse' });
      adj.set(l.targetNuid, rev);
    }

    const queue = [fromCard.nuid];
    const prev = new Map([[fromCard.nuid, null]]);
    while (queue.length > 0) {
      const cur = queue.shift();
      if (cur === toCard.nuid) break;
      for (const edge of adj.get(cur) ?? []) {
        if (prev.has(edge.next)) continue;
        prev.set(edge.next, { from: cur, rel: edge.rel, dir: edge.dir });
        queue.push(edge.next);
      }
    }

    if (!prev.has(toCard.nuid)) {
      return {
        ok: true,
        tool: 'huginn_path',
        mutated: false,
        summary: `Huginn found no visible path connecting "${fromCard.title}" to "${toCard.title}".`,
        data: { hops: -1, path: [] },
      };
    }

    const steps = [];
    let cur = toCard.nuid;
    while (cur && prev.get(cur)) {
      const p = prev.get(cur);
      const fromTitle = world.cards.get(p.from)?.title ?? p.from;
      const toTitle = world.cards.get(cur)?.title ?? cur;
      steps.unshift(
        p.dir === 'forward'
          ? `[[${fromTitle}]] >>${p.rel}>> [[${toTitle}]]`
          : `[[${fromTitle}]] <<${p.rel}<< [[${toTitle}]]`,
      );
      cur = p.from;
    }

    return {
      ok: true,
      tool: 'huginn_path',
      mutated: false,
      summary: `Huginn path (${steps.length} hop${steps.length === 1 ? '' : 's'}): ${steps.join(' ; ')}`,
      data: { hops: steps.length, steps },
    };
  }

  if (sub === 'mimir_create_card') {
    const title = String(toolIntent.title ?? '').trim();
    const content = String(toolIntent.content ?? '').trim() || `Vault card for "${title}".`;
    if (!title) {
      return { ok: false, tool: 'mimir_create_card', mutated: false, summary: 'Card title is required.' };
    }
    const batchId = `chat-tool-${Date.now().toString(36)}`;
    const existing = findCardByRef(world, title);
    let cardNuid;
    if (existing && !existing.deleted) {
      cardNuid = existing.nuid;
      state.engine.commands.card.update({
        actor: observer,
        batchId,
        nuid: existing.nuid,
        patch: { content },
        replaceFields: false,
        mode: 'discovery',
      });
    } else {
      cardNuid = allocateNextNuid(world, 'ODIN', 'CPT', title, 'SYD');
      state.engine.commands.card.create({
        actor: observer,
        batchId,
        card: {
          nuid: cardNuid,
          title,
          sig: 'CPT',
          type: 'CPT',
          tags: ['chat-created'],
          content,
          fields: { status: 'asserted', confidence_milli: '850' },
        },
        mode: 'discovery',
      });
    }
    state.mergedBatches.push(batchId);
    syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
    recordTrace('Odin Chat Tool', 'mimir_create_card', `${existing ? 'Updated' : 'Created'} "${title}" (${cardNuid}) [batch=${batchId}].`);
    return {
      ok: true,
      tool: 'mimir_create_card',
      mutated: true,
      batchId,
      cardNuid,
      summary: `${existing ? 'Updated' : 'Created'} vault card "${title}" (${cardNuid}) under undoable batch ${batchId}.`,
      data: { cardNuid, title, content, updated: Boolean(existing) },
    };
  }

  if (sub === 'mimir_create_link') {
    const fromName = String(toolIntent.from ?? '').trim();
    const toName = String(toolIntent.to ?? '').trim();
    const rel = String(toolIntent.rel ?? 'related_to').trim() || 'related_to';
    const src = fromName ? findCardByRef(world, fromName) : null;
    const tgt = toName ? findCardByRef(world, toName) : null;
    if (!src || src.deleted || !tgt || tgt.deleted) {
      return {
        ok: false,
        tool: 'mimir_create_link',
        mutated: false,
        summary: `Could not find both cards to link ("${fromName}" -> "${toName}").`,
      };
    }
    const batchId = `chat-tool-${Date.now().toString(36)}`;
    const linkId = makeUniqueLinkId('lnk-chat');
    state.engine.commands.link.create({
      actor: observer,
      batchId,
      link: {
        id: linkId,
        sourceNuid: src.nuid,
        targetNuid: tgt.nuid,
        relationshipType: rel,
        direction: normalizeEdgeDirection('forward'),
        axis: normalizeContainmentAxis(rel),
        isBidirectional: false,
      },
    });
    state.mergedBatches.push(batchId);
    syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
    recordTrace('Odin Chat Tool', 'mimir_create_link', `Linked "${src.title}" >>${rel}>> "${tgt.title}" [batch=${batchId}].`);
    return {
      ok: true,
      tool: 'mimir_create_link',
      mutated: true,
      batchId,
      linkId,
      summary: `Linked [[${src.title}]] >>${rel}>> [[${tgt.title}]] under undoable batch ${batchId}.`,
      data: { linkId, sourceNuid: src.nuid, targetNuid: tgt.nuid, rel },
    };
  }

  if (sub === 'mimir_undo') {
    const batchId = state.mergedBatches.pop();
    if (!batchId) {
      return {
        ok: false,
        tool: 'mimir_undo',
        mutated: false,
        summary: 'There is no recent chat/merge batch to undo.',
      };
    }
    state.engine.commands.change.undo({
      actor: observer,
      targetId: batchId,
      cascade: true,
    });
    syncWorldAndPersist({ reindex: true, saveVault: true, saveLexicon: false });
    recordTrace('Odin Chat Tool', 'mimir_undo', `Undid batch ${batchId}.`);
    return {
      ok: true,
      tool: 'mimir_undo',
      mutated: true,
      batchId,
      summary: `Undid batch "${batchId}" and restored the prior vault state.`,
      data: { undoneBatchId: batchId },
    };
  }

  if (sub === 'norn_plan') {
    const planned = planNornLearning({
      observer,
      role,
      actorName: 'Odin',
      useRealWorkingMemory: true,
    });
    const goalId = planned?.plan?.goalId ?? planned?.selectedGoal?.id ?? 'cognitive_idle';
    const steps = (planned?.plan?.steps ?? []).map((s) => s.actionId || s.action?.id || String(s));
    return {
      ok: true,
      tool: 'norn_plan',
      mutated: false,
      summary:
        steps.length > 0
          ? `Norn active goal "${goalId}" with ${steps.length} planned step(s): ${steps.join(' -> ')}.`
          : `Norn goal "${goalId}" is satisfied (0 pending plan steps needed).`,
      data: { goalId, steps },
    };
  }

  if (sub === 'valkyrie_fork') {
    const targetName = toolIntent.target ? String(toolIntent.target).trim() : '';
    const resolvedCard = targetName
      ? findCardByRef(world, targetName)
      : world.cards.get(getFocalNuid(world));
    if (!resolvedCard || resolvedCard.deleted) {
      return {
        ok: false,
        tool: 'valkyrie_fork',
        mutated: false,
        summary: targetName
          ? `Valkyrie fork could not find card "${targetName}".`
          : 'No focal card exists in the vault to run a Valkyrie check on.',
      };
    }

    const forbiddenFields = [];
    if (resolvedCard.fieldMeta) {
      for (const [k, meta] of Object.entries(resolvedCard.fieldMeta)) {
        if (meta?.visibility === 'hidden' || meta?.visibility === 'author-only') {
          forbiddenFields.push(k);
        }
      }
    }
    const dryRun = !toolIntent.commit;
    const goalSummary = `Audit & verify "${resolvedCard.title}"`;
    const forkRes = runValkyrieFork(state.engine, {
      forkId: `chat-valk-${Date.now().toString(36)}`,
      focalNuid: resolvedCard.nuid,
      scopeRootNuid: resolvedCard.nuid,
      goalSummary,
      maxRounds: 2,
      autoCanonicalizeOnPass: !dryRun,
      persistLessonsToMimir: !dryRun,
      planRound: ({ round, holdover }) => {
        const allBlocked = Array.from(new Set([...forbiddenFields, ...holdover.blockedFields]));
        if (round === 1) {
          return {
            strategies: [
              {
                branchId: 'skuld-r1-check',
                name: 'Skuld (Exploratory Audit)',
                actor: VALKYRIE_ROSTER.skuld.actorId,
                driveWeights: { curiosity: 900, safety: 880 },
                facts: {},
                constraints: { forbiddenFields: allBlocked, requirePlanSuccess: false, riskScore: 15, targetRiskCeiling: 60 },
                candidateWrites: [{ targetNuid: resolvedCard.nuid, fields: { valkyrie_goal: goalSummary, valkyrie_verified: true } }],
              },
              {
                branchId: 'sigrun-r1-verify',
                name: 'Sigrún (Boundary Check)',
                actor: VALKYRIE_ROSTER.sigrun.actorId,
                driveWeights: { integrity: 940, safety: 920 },
                facts: {},
                constraints: { forbiddenFields: allBlocked, requirePlanSuccess: false, riskScore: 12, targetRiskCeiling: 50 },
                candidateWrites: [{ targetNuid: resolvedCard.nuid, fields: { sigrun_checked: true } }],
              },
            ],
          };
        }
        return {
          strategies: [
            {
              branchId: `eir-r${round}-pivot`,
              name: 'Eir (Safe Repair)',
              actor: VALKYRIE_ROSTER.eir.actorId,
              driveWeights: { integrity: 950, safety: 910 },
              facts: {},
              constraints: { forbiddenFields: allBlocked, requirePlanSuccess: false, riskScore: 10, targetRiskCeiling: 50 },
              candidateWrites: [{ targetNuid: resolvedCard.nuid, fields: { valkyrie_verified: true } }],
            },
          ],
        };
      },
    });

    const canonicalized = Boolean(forkRes.canonicalized && !dryRun);
    if (canonicalized) {
      syncWorldAndPersist({ reindex: false, saveVault: true, saveLexicon: false });
    }

    // Concrete, deterministic findings (zero LM) so the verdict carries evidence, not just a flag.
    const countOccurrences = (hay, needle) => {
      let n = 0;
      let at = hay.indexOf(needle);
      while (at !== -1) {
        n += 1;
        at = hay.indexOf(needle, at + needle.length);
      }
      return n;
    };
    let tbdCount = countOccurrences(String(resolvedCard.content ?? ''), '[TBD]');
    for (const v of Object.values(resolvedCard.fields ?? {})) {
      if (String(v).includes('[TBD]')) tbdCount += 1;
    }
    let linkDegree = 0;
    for (const l of world.links) {
      if (l.sourceNuid === resolvedCard.nuid || l.targetNuid === resolvedCard.nuid) linkDegree += 1;
    }
    const boundaryState = resolvedCard.boundary?.state ?? 'open';
    const confidenceMilli = Number(resolvedCard.fields?.confidence_milli);
    const audit = {
      tbdCount,
      hiddenFieldCount: forbiddenFields.length,
      boundaryState,
      linkDegree,
      ...(Number.isFinite(confidenceMilli) ? { confidenceMilli } : {}),
    };
    const findings = [
      `Sigrún: ${tbdCount} unresolved [TBD]`,
      `Brynhildr: ${forbiddenFields.length} hidden field(s), boundary=${boundaryState}`,
      `Róta: ${linkDegree} link(s)${linkDegree === 0 ? ' (isolated)' : ''}`,
      ...(Number.isFinite(confidenceMilli) && confidenceMilli < 500 ? [`low confidence (${confidenceMilli} milli)`] : []),
    ];
    recordTrace(
      'Odin Chat Tool',
      'valkyrie_fork',
      `Valkyrie ${dryRun ? 'dry-run' : 'commit'} on "${resolvedCard.title}": verdict=${forkRes.verdict} (${forkRes.roundsExecuted} round(s)).`,
    );
    return {
      ok: true,
      tool: 'valkyrie_fork',
      mutated: canonicalized,
      summary: `Valkyrie ${dryRun ? 'dry-run audit' : 'fork'} on "${resolvedCard.title}": verdict=${forkRes.verdict} across ${forkRes.roundsExecuted} round(s) (${canonicalized ? 'promoted to canon' : 'canon untouched'}). ${findings.join('; ')}.`,
      data: {
        forkId: forkRes.forkId,
        focalNuid: resolvedCard.nuid,
        verdict: forkRes.verdict,
        roundsExecuted: forkRes.roundsExecuted,
        dryRun,
        canonicalized,
        audit,
      },
    };
  }

  if (sub === 'concept_proposals') {
    if (!conceptOps) {
      return { ok: false, tool: 'concept_proposals', mutated: false, summary: 'Concept pass is not available.' };
    }
    conceptOps.scan();
    const { staged, rejected } = conceptOps.list();
    if (staged.length === 0) {
      const why = rejected.length > 0
        ? ` (${rejected.length} candidate(s) were rejected, e.g. "${rejected[0].phrase}": ${rejected[0].verdicts.find((v) => !v.ok)?.reasons[0] ?? 'failed verification'})`
        : '';
      return {
        ok: true,
        tool: 'concept_proposals',
        mutated: false,
        summary: `I have no staged concept proposals right now${why}.`,
        data: { staged: [], rejected: rejected.map((p) => p.phrase) },
      };
    }
    const lines = staged.map(
      (p, i) =>
        `${i + 1}. "${p.phrase}" (seen ${p.recurrence}x, ${p.glossSource === 'needs-lm' ? 'needs LM-assisted gloss' : 'offline gloss ready'})`,
    );
    return {
      ok: true,
      tool: 'concept_proposals',
      mutated: false,
      summary: `Valkyries staged ${staged.length} concept proposal(s):\n${lines.join('\n')}\nSay "apply concepts" (or "apply concept <phrase>") to commit, or "dismiss concept <phrase>".`,
      data: { staged: staged.map((p) => p.phrase), rejected: rejected.map((p) => p.phrase) },
    };
  }

  if (sub === 'concept_apply') {
    if (!conceptOps) {
      return { ok: false, tool: 'concept_apply', mutated: false, summary: 'Concept pass is not available.' };
    }
    const res = await conceptOps.apply(toolIntent.target ?? null, loopback ?? null);
    if (res.applied.length === 0) {
      const skip = res.skipped.length > 0 ? ` Skipped: ${res.skipped.map((s) => `"${s.phrase}" (${s.reason})`).join('; ')}.` : '';
      return {
        ok: res.skipped.length === 0 && !toolIntent.target ? true : false,
        tool: 'concept_apply',
        mutated: false,
        summary: `No staged concepts were applied.${skip}`.trim(),
        data: { applied: [], skipped: res.skipped },
      };
    }
    return {
      ok: true,
      tool: 'concept_apply',
      mutated: true,
      batchId: res.batchId,
      cardNuid: res.applied[0].cardNuid ?? undefined,
      summary: `Applied ${res.applied.length} concept(s): ${res.applied.map((a) => `"${a.phrase}"`).join(', ')} under undoable batch ${res.batchId}.${res.skipped.length > 0 ? ` Skipped: ${res.skipped.map((s) => `"${s.phrase}" (${s.reason})`).join('; ')}.` : ''}`,
      data: { applied: res.applied, skipped: res.skipped },
    };
  }

  if (sub === 'concept_dismiss') {
    if (!conceptOps) {
      return { ok: false, tool: 'concept_dismiss', mutated: false, summary: 'Concept pass is not available.' };
    }
    const dismissed = conceptOps.dismiss(toolIntent.target ?? null);
    return {
      ok: dismissed.length > 0,
      tool: 'concept_dismiss',
      mutated: false,
      summary: dismissed.length > 0
        ? `Dismissed ${dismissed.length} concept proposal(s): ${dismissed.map((d) => `"${d}"`).join(', ')}.`
        : 'No staged concept proposal matched that name.',
      data: { dismissed },
    };
  }

  if (sub === 'sleep_step') {
    const stepRes = await runSingleSleepCycleStep(observer, role);
    const stepSummary = stepRes?.status?.lastStepSummary ?? stepRes?.step ?? {};
    return {
      ok: Boolean(stepRes?.ok !== false),
      tool: 'sleep_step',
      mutated: Number(stepSummary.appliedCount ?? 0) > 0,
      summary: `Executed 1 sleep cycle step (${stepSummary.stepAction ?? 'step'}: ${stepSummary.displayState ?? 'done'}, applied=${stepSummary.appliedCount ?? 0}, staged=${stepSummary.stagedCount ?? 0}).`,
      data: stepSummary,
    };
  }

  if (sub === 'organize_sources') {
    if (!sourceOps) {
      return { ok: false, tool: 'organize_sources', mutated: false, summary: 'Source boxing is not available.' };
    }
    const res = sourceOps.organize();
    if (!res.batchId) {
      return {
        ok: true,
        tool: 'organize_sources',
        mutated: false,
        summary: 'All eligible cards are already organized inside Source Boxes (or have no source_doc tag).',
        data: res,
      };
    }
    return {
      ok: true,
      tool: 'organize_sources',
      mutated: true,
      batchId: res.batchId,
      cardNuid: res.sources[0]?.boxNuid ?? undefined,
      summary: `Organized ${res.cardsBoxed} flat card(s) into ${res.boxesCreated} new and ${res.boxesReused} existing Source Box(es) under undoable batch ${res.batchId}.`,
      data: res,
    };
  }

  if (sub === 'task_create') {
    if (!taskOps) {
      return { ok: false, tool: 'task_create', mutated: false, summary: 'Task runner is not available.' };
    }
    const res = taskOps.create(toolIntent.goal, {
      ...(toolIntent.mode ? { mode: toolIntent.mode } : {}),
    });
    if (!res.ok) {
      return { ok: false, tool: 'task_create', mutated: false, summary: res.error || 'Could not create task card.' };
    }
    const t = res.task;
    const scopeLabel = t.scopeDocs.length > 0 ? t.scopeDocs.join(', ') : 'all visible Source Boxes/cards';
    return {
      ok: true,
      tool: 'task_create',
      mutated: true,
      batchId: res.batchId,
      cardNuid: t.nuid,
      summary: `Planned Task Card ${t.nuid} for "${t.goal}" (mode=${t.mode}, policy=${t.commitPolicy}, scope: ${scopeLabel}). Norn HTN steps: ${t.steps.join(' -> ')}. Status: ${t.status}. Queued for Sleep/Work loop or say "step task".`,
      data: { task: t },
    };
  }

  if (sub === 'task_step') {
    if (!taskOps) {
      return { ok: false, tool: 'task_step', mutated: false, summary: 'Task runner is not available.' };
    }
    const res = await taskOps.step(toolIntent.target ?? null);
    if (!res.ok) {
      return { ok: false, tool: 'task_step', mutated: false, summary: res.error || 'No task available to step.' };
    }
    const t = res.task;
    const stagedCount = t.stagedLowConf?.length ?? 0;
    const gapText = t.openGaps.length > 0 ? ` Open gaps: ${t.openGaps.slice(0, 3).join('; ')}.` : '';
    const stagedText = stagedCount > 0 ? ` ${stagedCount} low-confidence item(s) staged (say "approve task changes" or "dismiss task changes").` : '';
    return {
      ok: true,
      tool: 'task_step',
      mutated: Boolean(res.committedOps > 0 || !res.unchanged),
      ...(res.batchId ? { batchId: res.batchId } : {}),
      cardNuid: t.nuid,
      summary: `Executed "${res.executedStep ?? t.currentStep}" on ${t.nuid} (status=${t.status}, step=${t.stepIndex}/${t.steps.length}). ${t.findingsSummary || ''}${gapText}${stagedText}`.trim(),
      data: { task: t, executedStep: res.executedStep },
    };
  }

  if (sub === 'task_status') {
    if (!taskOps) {
      return { ok: false, tool: 'task_status', mutated: false, summary: 'Task runner is not available.' };
    }
    const tasks = taskOps.list();
    if (tasks.length === 0) {
      return {
        ok: true,
        tool: 'task_status',
        mutated: false,
        summary: 'No active or saved task cards exist in Mimir yet. Assign one with "your task is to ...".',
        data: { tasks: [] },
      };
    }
    const top = tasks[0];
    const findingsText = top.findings.length > 0
      ? top.findings.slice(0, 4).map((f, i) => `${i + 1}. [${f.confidenceMilli}/1000 ${f.commitTier}] ${f.label} (cards: ${f.sources.join(', ')})`).join('\n')
      : top.findingsSummary || 'No verified findings committed yet.';
    const gapsText = top.openGaps.length > 0 ? `\nOpen [TBD] gaps: ${top.openGaps.slice(0, 4).join('; ')}` : '';
    const stagedText = top.stagedLowConf?.length > 0
      ? `\nLow-confidence staged (${top.stagedLowConf.length}): say "approve task changes" or "dismiss task changes".`
      : '';
    return {
      ok: true,
      tool: 'task_status',
      mutated: false,
      cardNuid: top.nuid,
      summary: `Task ${top.nuid} (${top.status}, step ${top.stepIndex}/${top.steps.length}: ${top.currentStep}) — "${top.goal}":\n${findingsText}${gapsText}${stagedText}`,
      data: { task: top, tasks },
    };
  }

  if (sub === 'task_control') {
    if (!taskOps) {
      return { ok: false, tool: 'task_control', mutated: false, summary: 'Task runner is not available.' };
    }
    const action = toolIntent.action;
    if (action === 'approve') {
      const res = taskOps.approve(toolIntent.target ?? null);
      if (!res.ok) return { ok: false, tool: 'task_control', mutated: false, summary: res.error };
      return {
        ok: true,
        tool: 'task_control',
        mutated: res.applied > 0,
        ...(res.batchId ? { batchId: res.batchId } : {}),
        cardNuid: res.task.nuid,
        summary: res.applied > 0
          ? `Approved ${res.applied} low-confidence item(s) on ${res.task.nuid} under undoable batch ${res.batchId}.`
          : `No low-confidence items were staged on ${res.task.nuid}.`,
        data: { task: res.task, action },
      };
    }
    if (action === 'dismiss') {
      const res = taskOps.dismiss(toolIntent.target ?? null);
      if (!res.ok) return { ok: false, tool: 'task_control', mutated: false, summary: res.error };
      return {
        ok: true,
        tool: 'task_control',
        mutated: res.dismissed > 0,
        cardNuid: res.task.nuid,
        summary: `Dismissed ${res.dismissed} staged low-confidence item(s) on ${res.task.nuid}.`,
        data: { task: res.task, action },
      };
    }
    const res = taskOps.control(toolIntent.target ?? null, action);
    if (!res.ok) return { ok: false, tool: 'task_control', mutated: false, summary: res.error };
    return {
      ok: true,
      tool: 'task_control',
      mutated: false,
      cardNuid: res.task.nuid,
      summary: `Task ${res.task.nuid} is now ${res.task.status}.`,
      data: { task: res.task, action },
    };
  }

  if (sub === 'catalogue_op' && toolIntent?.op) {
    const opRes = executeCatalogueOp(state.engine, 'default', toolIntent, {
      observer,
      role,
      actingForCreator: role === 'creator',
      ...(toolIntent.candidateIds ? { candidateIds: new Set(toolIntent.candidateIds) } : {}),
    });
    return {
      ok: opRes.ok,
      tool: `catalogue_op:${opRes.op}`,
      mutated: false,
      ...(opRes.citedNuids?.[0] ? { cardNuid: opRes.citedNuids[0] } : {}),
      summary: opRes.summary,
      data: opRes,
    };
  }

  return {
    ok: false,
    tool: sub || 'unknown',
    mutated: false,
    summary: `Unknown chat tool "${sub}".`,
  };
}
