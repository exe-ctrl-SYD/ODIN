// @target: /apps/observatory/diagnostics.mjs [new file] | @lang: javascript | @theory: Automata Theory & Observability
// @intent: Provide structured error logging (JSONL + ring buffer), plain-English error translations, AI-ready Markdown bug reports, and isolated Core Self-Tests.

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

import {
  EchoStateReservoir,
  createDualControlState,
  createEngine,
  createInMemoryStore,
  deduplicateHorizonByCmi,
  detectEchoChamberTir,
  evaluateBehavioralControlStep,
} from '../../packages/core/dist/index.js';
import {
  analyzeProseWithTextacy,
  computeCompressionMetrics,
} from '../../packages/linguistics/dist/index.js';
import {
  cherryPickBranchToCanon,
  runSpeculativeSwarm,
} from '../../packages/swarm/dist/index.js';

const ERROR_EXPLANATIONS = [
  {
    match: (msg, code) => code === 'LS3136' || /LS3136|Shadow/i.test(msg),
    summary: 'Shadow (mature/restricted) content was rejected because Shadow mode is turned off for this world.',
    suggestion: 'Enable "Shadow Opt-In" in Core Workbench -> World Controls, or remove Shadow/SEX fields before importing.',
  },
  {
    match: (msg) => /Atomic import rejected/i.test(msg),
    summary: 'Yggdrasil stopped the entire import batch before writing anything so your world stays clean and uncorrupted.',
    suggestion: 'Inspect the exact collision or duplicate NUID listed in the error message, uncheck or rename the conflicting card, and retry.',
  },
  {
    match: (msg) => /retired/i.test(msg),
    summary: 'This NUID belongs to a card that was previously created and undone. Odin permanently retires undone NUIDs so timelines never collide.',
    suggestion: 'Let Yggdrasil generate a fresh NUID (leave the NUID blank) or use a slightly different code.',
  },
  {
    match: (msg) => /reserved by a profile alias/i.test(msg),
    summary: 'This NUID is reserved as an alias pointing to a merged character profile.',
    suggestion: 'Update the existing target Character card instead of reusing the merged profile NUID.',
  },
  {
    match: (msg) => /Huginn choke point/i.test(msg),
    summary: 'A Core read query was called without telling Huginn who is observing ({ observer, role }).',
    suggestion: 'Select an observer lens in the top bar, or hand this error report to your coding AI to add { observer, role } to that query.',
  },
  {
    match: (msg, code) => code === 'PDF_ENCRYPTED' || /Encrypted|password-protected/i.test(msg),
    summary: 'This PDF is encrypted or password-protected, so Odin cannot read its text locally.',
    suggestion: 'Save an unencrypted copy of the PDF (e.g., Print -> Save as PDF) or export it to .md / .txt and upload again.',
  },
  {
    match: (msg, code) => code === 'PDF_NO_TEXT' || /no extractable text|scanned/i.test(msg),
    summary: 'This PDF appears to contain scanned images or vector shapes rather than selectable text.',
    suggestion: 'Run OCR on the PDF first, or copy/paste its text into a .txt/.md file or the "Add Pasted Note" box.',
  },
  {
    match: (msg, code) => code === 'PDF_TOO_LARGE' || code === 'TEXT_TOO_LARGE',
    summary: 'The uploaded document exceeds Odin’s memory safety limit.',
    suggestion: 'Split the document into smaller chapters or sections before uploading to Yggdrasil.',
  },
  {
    match: (msg, code) =>
      code === 'PDF_EMPTY_PAYLOAD' ||
      /Empty or missing PDF payload|Missing PDF binary payload|is 0 bytes/i.test(msg),
    summary: 'The uploaded PDF arrived empty (0 bytes) — usually caused by an un-downloaded cloud placeholder (e.g. OneDrive) or a failed browser file read.',
    suggestion: 'Confirm the PDF has a non-zero file size locally on disk, refresh Observatory, and drop it into Yggdrasil again.',
  },
  {
    match: (msg, code) => code === 'PDF_INVALID',
    summary: 'The uploaded file does not look like a valid PDF document (%PDF- header missing).',
    suggestion: 'Verify the file is a real PDF (not renamed .doc/.html) and try exporting it again.',
  },
  {
    match: (msg, code) => code === 'UNSUPPORTED_FORMAT',
    summary: 'This file extension is not supported by Yggdrasil yet.',
    suggestion: 'Upload a .md, .txt, or .pdf document.',
  },
  {
    match: (msg, code) => code === 'EADDRINUSE' || /EADDRINUSE|address already in use/i.test(msg),
    summary: 'Another process is already listening on the Observatory port.',
    suggestion: 'Close the older terminal/server on port 3100, or start Odin with PORT=3101.',
  },
  {
    match: (msg) => /Body too large/i.test(msg),
    summary: 'The request payload sent to the server was larger than the route safety limit.',
    suggestion: 'Upload fewer files at once or split large PDFs into smaller parts.',
  },
  {
    match: (msg) => /Creator rights required/i.test(msg),
    summary: 'This command requires Creator clearance rather than an NPC or Scribe actor.',
    suggestion: 'Switch the Huginn Lens to "creator:odin (Author)" or hand this report to your coding AI.',
  },
  {
    match: (msg) => /Not found/i.test(msg),
    summary: 'The requested API endpoint or entity could not be found.',
    suggestion: 'Restart the dev server (`npm run dev`) so frontend and backend routes match, then refresh.',
  },
];

export function explainErrorPlainEnglish(message, code = '') {
  const msgStr = String(message ?? '');
  const codeStr = String(code ?? '');
  for (const rule of ERROR_EXPLANATIONS) {
    if (rule.match(msgStr, codeStr)) {
      return { summary: rule.summary, suggestion: rule.suggestion };
    }
  }
  return {
    summary: 'Odin encountered an unexpected runtime or validation error.',
    suggestion: 'Click "Copy for Coding AI" below and paste the Markdown report directly into your AI coding assistant.',
  };
}

export function createErrorLogStore({ logFilePath, maxEntries = 150 } = {}) {
  const entries = [];
  let seq = 0;

  function record(raw) {
    seq += 1;
    const message = String(raw?.message ?? 'Unknown error');
    const code = raw?.code ? String(raw.code) : undefined;
    const explained = explainErrorPlainEnglish(message, code);
    const entry = {
      id: `err-${seq}`,
      timestamp: new Date().toISOString(),
      severity: raw?.severity === 'warn' || raw?.severity === 'info' ? raw.severity : 'error',
      source: String(raw?.source ?? 'server'),
      ...(raw?.route ? { route: String(raw.route) } : {}),
      ...(raw?.statusCode !== undefined ? { statusCode: Number(raw.statusCode) } : {}),
      ...(code ? { code } : {}),
      message,
      plainEnglish: raw?.plainEnglish ? String(raw.plainEnglish) : explained.summary,
      suggestion: raw?.suggestion ? String(raw.suggestion) : explained.suggestion,
      ...(raw?.stack ? { stack: String(raw.stack).split('\n').slice(0, 10).join('\n') } : {}),
      ...(raw?.context ? { context: raw.context } : {}),
      ...(raw?.worldSnapshot ? { worldSnapshot: raw.worldSnapshot } : {}),
    };

    entries.unshift(entry);
    if (entries.length > maxEntries) {
      entries.length = maxEntries;
    }

    if (logFilePath) {
      try {
        fs.mkdirSync(path.dirname(logFilePath), { recursive: true });
        fs.appendFileSync(logFilePath, `${JSON.stringify(entry)}\n`, 'utf8');
      } catch {
        // Never allow disk logging failures to crash the server
      }
    }

    return entry;
  }

  function list() {
    return entries.map((e) => ({ ...e }));
  }

  function clear({ clearDisk = false } = {}) {
    entries.length = 0;
    seq = 0;
    if (clearDisk && logFilePath) {
      try {
        fs.writeFileSync(logFilePath, '', 'utf8');
      } catch {
        // Never allow disk clear failures to crash the server
      }
    }
  }

  function counts() {
    let error = 0;
    let warn = 0;
    let info = 0;
    for (const e of entries) {
      if (e.severity === 'warn') warn += 1;
      else if (e.severity === 'info') info += 1;
      else error += 1;
    }
    return { error, warn, info, total: entries.length };
  }

  return { record, list, clear, counts };
}

export function formatAiDiagnosticReport({
  entries = [],
  pipelineTrace = [],
  worldTelemetry = {},
  userNote = '',
  selftestResult = null,
} = {}) {
  const mem = process.memoryUsage();
  const heapUsedMB = (mem.heapUsed / (1024 * 1024)).toFixed(1);
  const rssMB = (mem.rss / (1024 * 1024)).toFixed(1);

  const lines = [
    '# Odin Diagnostic Report (Ready for Coding AI)',
    '',
    `- **Generated:** ${new Date().toISOString()}`,
    `- **Runtime:** Node ${process.version} (${process.platform}/${process.arch})`,
    `- **Memory:** ${heapUsedMB} MB heap used / 96 MB cap (RSS ${rssMB} MB)`,
    '',
    '## World State Snapshot',
    `- **World / Scenario:** ${worldTelemetry.scenarioId ?? 'default'} (${worldTelemetry.stage ?? 'unknown'})`,
    `- **Tick:** ${worldTelemetry.tick ?? 0}`,
    `- **Authoring Mode:** ${worldTelemetry.authoringMode ?? 'unknown'} | **Shadow:** ${worldTelemetry.shadowEnabled ? 'enabled' : 'disabled'} | **Time Mode:** ${worldTelemetry.timeMode ?? 'unknown'}`,
    `- **Canonical Hash:** \`${worldTelemetry.canonicalHash ?? 'n/a'}\``,
    `- **Runtime Hash:** \`${worldTelemetry.runtimeHash ?? 'n/a'}\``,
    `- **Scale:** ${worldTelemetry.totalCards ?? 0} cards, ${worldTelemetry.totalLinks ?? 0} links, ${worldTelemetry.pendingProposals ?? 0} pending proposals, ${worldTelemetry.tbdCount ?? 0} TBD gaps`,
    `- **Journal:** ${worldTelemetry.journalCount ?? 0} events (${worldTelemetry.journalValid ? 'VALID hash chain' : 'INVALID hash chain'})`,
    '',
  ];

  if (userNote && userNote.trim()) {
    lines.push('## User Observation', '', userNote.trim(), '');
  }

  if (selftestResult) {
    lines.push(
      '## Latest Core Self-Test Run',
      `- **Ran At:** ${selftestResult.ranAt}`,
      `- **Result:** ${selftestResult.passed}/${selftestResult.total} passed (${selftestResult.durationMs} ms)`,
      '',
    );
    for (const chk of selftestResult.checks ?? []) {
      lines.push(`- [${chk.ok ? 'PASS' : 'FAIL'}] **${chk.name}** (${chk.durationMs} ms): ${chk.detail}`);
      if (!chk.ok && chk.error) {
        lines.push(`  - Error: \`${chk.error}\``);
      }
    }
    lines.push('');
  }

  lines.push('## Recent Pipeline Trace (Latest 15)');
  const recentTrace = pipelineTrace.slice(0, 15);
  if (recentTrace.length === 0) {
    lines.push('_No pipeline events recorded yet._', '');
  } else {
    for (const tr of recentTrace) {
      lines.push(`- \`${tr.timestamp}\` **[${tr.module}]** (${tr.stage}) — ${tr.summary}`);
    }
    lines.push('');
  }

  lines.push(`## Captured Errors & Warnings (${entries.length})`);
  if (entries.length === 0) {
    lines.push('_No errors or warnings recorded._');
  } else {
    for (const err of entries.slice(0, 25)) {
      lines.push(
        '',
        `### ${err.id} [${err.severity.toUpperCase()}] ${err.source}${err.route ? ` (${err.route})` : ''}`,
        `- **Time:** ${err.timestamp}`,
        `- **Plain English:** ${err.plainEnglish}`,
        `- **Suggested Fix:** ${err.suggestion}`,
        `- **Exact Message:** \`${err.message}\``,
      );
      if (err.code) lines.push(`- **Code:** \`${err.code}\``);
      if (err.statusCode !== undefined) lines.push(`- **HTTP Status:** ${err.statusCode}`);
      if (err.context) {
        lines.push('- **Context:**', '```json', JSON.stringify(err.context, null, 2), '```');
      }
      if (err.stack) {
        lines.push('- **Stack:**', '```', err.stack, '```');
      }
    }
  }

  return lines.join('\n');
}

function runCheck(id, name, fn) {
  const t0 = performance.now();
  try {
    const detail = fn();
    return {
      id,
      name,
      ok: true,
      durationMs: Math.round((performance.now() - t0) * 10) / 10,
      detail: String(detail ?? 'Passed'),
    };
  } catch (err) {
    return {
      id,
      name,
      ok: false,
      durationMs: Math.round((performance.now() - t0) * 10) / 10,
      detail: err instanceof Error ? err.message : String(err),
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined,
    };
  }
}

export function runCoreSelfTests() {
  const startedAt = performance.now();
  const checks = [];

  checks.push(
    runCheck('yggdrasil-import', 'Yggdrasil Import Dry-Run & Atomic Rollback', () => {
      const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery' } } });
      const engine = createEngine({ store });
      const before = engine.queries.canonicalHash();

      const plan = engine.queries.yggdrasil.plan({
        actor: 'creator:odin',
        observer: 'creator:odin',
        role: 'creator',
        markdownFiles: [
          {
            path: 'selftest/heimdall.md',
            content: '---\ntitle: Heimdall\nsig: CHA\nnexus_uid: SELF-CHA-HEIMDL-FE-SYD\ncha_goal: "[TBD: Guard Bifrost?]"\n---\nGate watcher.',
          },
        ],
      });
      if (plan.wizard !== 'Yggdrasil') throw new Error(`Expected wizard Yggdrasil, got ${plan.wizard}`);
      if (!plan.valid || plan.cards.length !== 1) throw new Error('Expected 1 valid planned card');
      if (engine.queries.canonicalHash() !== before) throw new Error('Dry-run plan mutated canonical hash');

      let threw = false;
      try {
        engine.commands.yggdrasil.commit({
          actor: 'creator:odin',
          cards: [
            { nuid: 'SELF-LOC-BIFRST-FE-SYD', title: 'Bifrost', sig: 'LOC' },
            { nuid: 'SELF-LOC-BIFRST-FE-SYD', title: 'Bifrost Dup', sig: 'LOC' },
          ],
        });
      } catch {
        threw = true;
      }
      if (!threw) throw new Error('Duplicate NUID commit was not rejected atomically');
      if (engine.queries.canonicalHash() !== before) throw new Error('Rejected commit mutated canonical hash');

      const committed = engine.commands.yggdrasil.commit({
        actor: 'scribe:selftest',
        mode: 'discovery',
        batchId: 'selftest-ygg-1',
        cards: plan.cards,
      });
      if (committed.wizard !== 'Yggdrasil' || !committed.applied) {
        throw new Error('Yggdrasil discovery commit failed');
      }

      const undone = engine.commands.change.undo({ actor: 'creator:odin', targetId: 'selftest-ygg-1' });
      if (!undone.ok || engine.queries.canonicalHash() !== before) {
        throw new Error('Batch undo failed to restore exact canonical hash');
      }
      return 'Dry-run 0 writes, duplicate-NUID rollback, commit, and undo verified';
    }),
  );

  checks.push(
    runCheck('huginn-gate', 'Huginn Epistemic Secrecy & Fail-Closed Gate', () => {
      const store = createInMemoryStore();
      const engine = createEngine({ store });
      engine.commands.card.create({
        actor: 'creator:odin',
        card: {
          nuid: 'SELF-CHA-KEEPER-FE-SYD',
          title: 'Secret Keeper',
          sig: 'CHA',
          fields: {
            cha_role: 'Archivist',
            cha_secret_cipher: 'REDACTED_VAULT_TOKEN_42',
          },
          fieldMeta: {
            cha_secret_cipher: { visibility: 'hidden', self: 'unaware' },
          },
        },
      });
      engine.commands.knowledge.assert({
        actor: 'creator:odin',
        event: {
          id: 'k-self-obs',
          kind: 'observed',
          observerNuid: 'agent:trusted',
          subjectNuid: 'SELF-CHA-KEEPER-FE-SYD',
          revealedVisibility: 'public',
        },
      });

      const agentCtx = engine.queries.context.loreContext({
        focalNuid: 'SELF-CHA-KEEPER-FE-SYD',
        observer: 'agent:trusted',
        role: 'npc-agent',
      });
      if (!agentCtx.allowed) throw new Error('Expected observed sub-agent to have public clearance');
      if (agentCtx.text.includes('REDACTED_VAULT_TOKEN_42')) {
        throw new Error('Huginn leaked hidden field into @LORE_CONTEXT');
      }

      const strangerCtx = engine.queries.context.loreContext({
        focalNuid: 'SELF-CHA-KEEPER-FE-SYD',
        observer: 'external:untrusted',
        role: 'npc-agent',
      });
      if (strangerCtx.allowed) throw new Error('Unlinked observer was not fail-closed blocked');
      return 'Hidden fields stripped for sub-agents; unlinked observers blocked fail-closed';
    }),
  );

  checks.push(
    runCheck('textacy-compression', 'Textacy NLP & Token Compression', () => {
      const prose =
        'Throughout the frozen fourth watch before dawn along the western borderlands, Commander Vaelen maintained careful visual surveillance over the stone spans of Ashen Bridge above Iron Gorge while covert operatives from the Smuggler Guild ferried unmarked ironbound crates beneath Mist Gate. ' +
        'Earlier in the evening, Quartermaster Seren carefully forged two calibrated obsidian signal flares inside the garrison smithy and sent an urgent dispatch warning Commander Vaelen that an aggressive Iron Hound pack stalks the slick southern causeway approaches whenever mist settles over the gorge.';
      const analysis = analyzeProseWithTextacy(prose);
      if (analysis.entities.length < 2) throw new Error(`Expected >=2 entities, got ${analysis.entities.length}`);
      const metrics = computeCompressionMetrics(
        prose,
        '@LORE_CONTEXT 1\n@NODE {"id":"SELF-CHA-VAELEN-FE-SYD","type":"CHA","label":"Vaelen","canonicalFacts":{"role":"Commander"}}',
        analysis.loreScriptContext,
      );
      if (metrics.tokenSavingsPct <= 0) {
        throw new Error(`Expected positive token savings, got ${metrics.tokenSavingsPct}%`);
      }
      return `Extracted ${analysis.entities.length} entities, ${analysis.svoTriples.length} SVO triples (-${metrics.tokenSavingsPct}% tokens)`;
    }),
  );

  checks.push(
    runCheck('speculative-swarm', 'Speculative Swarm Canon Protection & Cherry-Pick Undo', () => {
      const store = createInMemoryStore({ default: { settings: { authoringMode: 'discovery', timeMode: 'step' } } });
      const engine = createEngine({ store });
      engine.commands.card.create({
        actor: 'creator:odin',
        card: {
          nuid: 'SELF-CHA-SWARM-FE-SYD',
          title: 'Swarm Core',
          sig: 'CHA',
          fields: {
            odin_drive_weights_json: JSON.stringify({ safety: 500, curiosity: 500 }),
            cha_secret_key: 'UNTOUCHED_SECRET',
          },
        },
      });
      const before = engine.queries.canonicalHash();
      const swarm = runSpeculativeSwarm(engine, {
        focalNuid: 'SELF-CHA-SWARM-FE-SYD',
        seed: 42,
        strategies: [
          {
            branchId: 'alpha-bad',
            name: 'Reckless',
            actor: 'agent:alpha',
            driveWeights: { safety: 100, curiosity: 300 },
            facts: { danger_perceived: true, lead_available: false },
            candidateWrites: [{ targetNuid: 'SELF-CHA-SWARM-FE-SYD', fields: { cha_secret_key: 'LEAKED' } }],
            constraints: { forbiddenFields: ['cha_secret_key'], riskScore: 90, targetRiskCeiling: 40 },
          },
          {
            branchId: 'gamma-good',
            name: 'Verified',
            actor: 'agent:gamma',
            driveWeights: { safety: 940, curiosity: 820 },
            facts: { danger_perceived: true, lead_available: true },
            candidateWrites: [{ targetNuid: 'SELF-CHA-SWARM-FE-SYD', fields: { cha_mode: 'verified' } }],
            constraints: { forbiddenFields: ['cha_secret_key'], riskScore: 8, targetRiskCeiling: 40 },
          },
        ],
      });

      if (swarm.mainCanonHashBefore !== before || swarm.mainCanonHashAfter !== before) {
        throw new Error('Speculative swarm mutated main canon during exploration');
      }
      if (swarm.winner?.branchId !== 'gamma-good') {
        throw new Error(`Expected gamma-good winner, got ${swarm.winner?.branchId}`);
      }
      const pick = cherryPickBranchToCanon(engine, swarm.winner, { actor: 'creator:odin', adaptCoreParameters: true });
      if (!pick.ok || engine.queries.canonicalHash() === before) {
        throw new Error('Cherry-pick did not merge cleanly');
      }
      const undone = engine.commands.change.undo({ actor: 'creator:odin', targetId: pick.batchId, cascade: true });
      if (!undone.ok || engine.queries.canonicalHash() !== before) {
        throw new Error('Swarm cherry-pick undo did not restore exact canonical hash');
      }
      return '0 canon pollution during fork, winner merged & undone cleanly';
    }),
  );

  checks.push(
    runCheck('journal-replay', 'Journal Hash Chain & Replay Projection', () => {
      const engine = createEngine();
      engine.commands.world.importGenesis({ actor: 'creator:selftest', idempotencyKey: 'selftest-gen' });
      engine.commands.world.settings.update({ actor: 'creator:selftest', settings: { authoringMode: 'discovery' } });
      engine.commands.card.create({
        actor: 'creator:selftest',
        card: { nuid: 'SELF-LOC-KEEP-FE-SYD', title: 'Iron Keep', sig: 'LOC', fields: { loc_climate: 'Cold' } },
      });
      const replay = engine.queries.replay();
      if (!replay.verification.valid) {
        throw new Error(`Journal verification failed: ${replay.verification.error}`);
      }
      if (replay.projectionHash !== replay.storedWorldHash) {
        throw new Error('Replay projection hash diverged from stored world hash');
      }
      return `${replay.verification.count} journal events verified; projection hash matches stored state`;
    }),
  );

  checks.push(
    runCheck('phase7-organs', 'Phase 7 Organs (Bifröst, Sköll & Hati, Niflheim, Forseti)', () => {
      const dedup = deduplicateHorizonByCmi(
        [
          { id: 'dup', text: 'thermal coolant loop', baseScoreMilli: 900 },
          { id: 'novel', text: 'bypass manifold valve surge', baseScoreMilli: 700 },
        ],
        { goalText: 'thermal coolant loop bypass manifold valve', parentLidText: 'thermal coolant loop' },
      );
      if (!dedup.selected.some((s) => s.candidate.id === 'novel')) {
        throw new Error('Forseti CMI dedup failed to prioritize novel clue');
      }
      const tir = detectEchoChamberTir([
        { id: 'a', indexMilli: 1650, incidenceDeg: 60 },
        { id: 'b', indexMilli: 1000, incidenceDeg: 30 },
      ]);
      if (!tir.tirDetected) throw new Error('Bifröst TIR echo chamber was not detected');
      const brake = evaluateBehavioralControlStep(
        createDualControlState({ sesMilli: 1000, sisMilli: 800 }),
        { cueMilli: 1000, contextFitMilli: 1000 },
      );
      if (brake.decision !== 'halt_brake' || brake.allowed) {
        throw new Error(`Sköll & Hati brake expected halt_brake, got ${brake.decision}`);
      }
      const reservoir = new EchoStateReservoir({ capacity: 8, baselineHeatMilli: 100, initialHeatMilli: 800 });
      const cool = reservoir.coolBeaconList([{ chunkId: 'c1', heatMilli: 900 }], 4);
      if (!(cool.meanHeatAfterMilli < cool.meanHeatBeforeMilli)) {
        throw new Error('Niflheim EchoStateReservoir did not reduce beacon heat');
      }
      return `CMI dedup OK, TIR=[BIAS/TIR], brake=${brake.decision}, heat ${cool.meanHeatBeforeMilli}->${cool.meanHeatAfterMilli}`;
    }),
  );

  const passed = checks.filter((c) => c.ok).length;
  const failed = checks.length - passed;
  return {
    ok: failed === 0,
    ranAt: new Date().toISOString(),
    durationMs: Math.round((performance.now() - startedAt) * 10) / 10,
    passed,
    failed,
    total: checks.length,
    checks,
  };
}
