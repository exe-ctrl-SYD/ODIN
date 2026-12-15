// @target: /scripts/lorescript-safety.test.mjs [new file] | @lang: javascript | @theory: Computability Theory
// @intent: Regression tests for LoreScript canon safety: HTN bindings, failed writes, scopes, version default, fork merge, and fixed-point scaling.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FIXED_SCALE,
  TBD_SENTINEL,
  analyzeLoreScriptDocument,
  compileLoreScriptForks,
  compileLoreScriptProgram,
  compileLoreScriptScopeBoundaries,
  createEngine,
  createUnifiedCognitiveCore,
  edgeIntroducedCardFields,
  evaluateCondition,
  evaluateLoreScript,
  getDefaultYggdrasilLexicon,
  parseAndEvaluate,
  parseAndEvaluateInteger,
  parseMathExpression,
  planGoal,
  planLoreScriptCanonCommit,
  speculativeForkMayMerge,
  stableJsonStringify,
  validateMathExpression,
} from '../packages/core/dist/index.js';
import { runValkyrieForkFromLoreScript } from '../packages/swarm/dist/index.js';

const DOCUMENTED_HTN = [
  '---',
  'lorescript: "5.0"',
  '---',
  '$alert_open = [1]',
  '@ACT:scan_logs "Scan Gateway Logs" {',
  '  domain: ops',
  '  cost: 1',
  '  pre: alert_open == true',
  '  eff: set logs_scanned = true',
  '}',
  '@ACT:verify_parity "Verify Parity" {',
  '  domain: ops',
  '  cost: 1',
  '  pre: logs_scanned == true',
  '  eff: set parity_verified = true',
  '}',
  '@TASK:resolve_outage "Resolve Outage" { domain: ops }',
  '@METHOD:m_resolve {',
  '  task: resolve_outage',
  '  priority: 10',
  '  subtasks: [scan_logs, verify_parity]',
  '}',
].join('\n');

test('LoreScript $vars reach the documented HTN example', () => {
  const core = createUnifiedCognitiveCore();
  const exec = core.executeLoreScriptProgram(DOCUMENTED_HTN);
  assert.equal(exec.program.ok, true);
  assert.equal(exec.htnPlan && exec.htnPlan.ok, true, exec.htnPlan && exec.htnPlan.reason);
  assert.deepEqual(
    exec.htnPlan.plan.steps.map((step) => step.actionId),
    ['scan_logs', 'verify_parity'],
  );
});

test('failed LoreScript writes nothing, and speculative scopes stay off canon until a fork merges', () => {
  const lex = getDefaultYggdrasilLexicon();
  const before = lex.size;
  const failed = compileLoreScriptProgram([
    '---',
    'lorescript: "6.0"',
    '---',
    '@CONCEPT:safety_should_not_land { pos: noun, gloss: "must not enter Yggdrasil" }',
    '[[SafetyGhost]] >>causal:knows>> [[SafetyOther]]',
    '@SCOPE:SafetyGhost { state: open, clearance: public }',
  ].join('\n'));
  assert.equal(failed.ok, false);
  assert.ok(failed.ruleset.errors.some((err) => err.type === 'unknown_version'));
  const refused = planLoreScriptCanonCommit(failed, { speculative: true });
  assert.equal(refused.reason, 'program_not_ok');
  assert.equal(refused.writeEdges, false);
  assert.equal(refused.writeScopes, false);
  assert.equal(refused.writeConcepts, false);
  assert.equal(refused.runDeclaredForks, false);

  const core = createUnifiedCognitiveCore();
  const exec = core.executeLoreScriptProgram([
    '---',
    'lorescript: "6.0"',
    '---',
    '@CONCEPT:safety_should_not_land { pos: noun, gloss: "must not enter Yggdrasil" }',
    '[[SafetyGhost]] >>causal:knows>> [[SafetyOther]]',
  ].join('\n'));
  assert.equal(exec.program.ok, false);
  assert.equal(exec.conceptsCommitted.length, 0);
  assert.equal(exec.edgesAdded, 0);
  assert.equal(lex.size, before);

  const edgeSource = '[[SafetyGhost]] >>causal:knows>> [[SafetyOther]]';
  const okEdges = compileLoreScriptProgram(`---\nlorescript: "5.0"\n---\n${edgeSource}`);
  assert.equal(okEdges.ok, true);
  const speculative = planLoreScriptCanonCommit(okEdges, { speculative: true });
  // Step 4 cross-cutting guard (commitPolicy.ts:57): speculative LoreScript must not write canon edges directly
  assert.equal(speculative.writeEdges, false);
  assert.equal(speculative.stageEdgesOnFork, true);
  assert.equal(speculative.writeScopes, false);
  assert.equal(speculative.writeConcepts, false);
  const direct = planLoreScriptCanonCommit(okEdges, { speculative: false });
  assert.equal(direct.writeEdges, true);
  assert.equal(direct.writeScopes, true);
  assert.equal(direct.writeConcepts, true);

  const placeholder = edgeIntroducedCardFields(edgeSource, 'SafetyOther');
  assert.equal(placeholder.status, 'tbd');
  assert.equal(placeholder.created_by, 'edge');
  assert.equal(placeholder.source_span, `${edgeSource.indexOf('[[SafetyOther]]')}:${edgeSource.indexOf('[[SafetyOther]]') + '[[SafetyOther]]'.length}`);

  const scoped = compileLoreScriptProgram([
    '---',
    'lorescript: "5.0"',
    '---',
    '@SCOPE:SafetyGhost { state: open, clearance: public }',
    '@FORK:hold "hold the scope" {',
    '  focal: "SafetyGhost"',
    '  goal: "do not merge"',
    '  max_rounds: 1',
    '  valkyries: [eir]',
    '}',
  ].join('\n'));
  const held = planLoreScriptCanonCommit(scoped, { speculative: true });
  assert.equal(held.stageScopesOnFork, true);
  assert.equal(held.writeScopes, false);
  assert.equal(speculativeForkMayMerge(scoped, ['passed']), false);
  assert.equal(speculativeForkMayMerge({ ...scoped, forks: [{ autoMerge: true }] }, ['passed']), false);
  assert.equal(speculativeForkMayMerge({ ...scoped, forks: [{ autoMerge: true }] }, ['passed'], { speculative: true }), false);
  assert.equal(speculativeForkMayMerge({ ...scoped, forks: [{ autoMerge: true }] }, ['passed'], { allowAutoMerge: true }), true);
  assert.equal(speculativeForkMayMerge({ ...scoped, forks: [{ autoMerge: true }] }, ['failed'], { allowAutoMerge: true }), false);
});

test('@SCOPE unknown values fail closed', () => {
  const typo = compileLoreScriptScopeBoundaries('@SCOPE:Vault { state: seald, clearance: publc }');
  assert.equal(typo.length, 1);
  assert.equal(typo[0].state, 'sealed');
  assert.equal(typo[0].clearance, 'hidden');

  const valid = compileLoreScriptScopeBoundaries('@SCOPE:Vault { state: open, clearance: public }');
  assert.equal(valid[0].state, 'open');
  assert.equal(valid[0].clearance, 'public');

  const sealed = compileLoreScriptScopeBoundaries('@SCOPE:Vault { state: sealed, clearance: hidden }');
  assert.equal(sealed[0].state, 'sealed');
  assert.equal(sealed[0].clearance, 'hidden');
});

test('missing LoreScript frontmatter is v5 and [TBD] is never coerced', () => {
  const missing = evaluateLoreScript('$A = [TBD]\n$Sum = { 7 + $A }');
  assert.equal(missing.versionMode, '5.0');
  assert.equal(missing.bindings.A, TBD_SENTINEL);
  assert.equal(missing.bindings.Sum, TBD_SENTINEL);
  assert.equal(isTbd(missing.bindings.Sum), true);

  const legacy = evaluateLoreScript('---\nlorescript: "3.0"\n---\n$A = [TBD]\n$Sum = { 7 + $A }');
  assert.equal(legacy.versionMode, '3.0');
  assert.equal(legacy.bindings.Sum, TBD_SENTINEL);

  const unknown = evaluateLoreScript('---\nlorescript: "6.0"\n---\n$A = [1]');
  assert.equal(unknown.versionMode, '5.0');
  assert.ok(unknown.errors.some((err) => err.type === 'unknown_version' && err.version === '6.0'));

  const ctx = { actor: null, target: null, self: null, bindings: { A: TBD_SENTINEL } };
  const notUnknown = evaluateCondition('NOT %A% > 3', ctx);
  assert.equal(notUnknown.kleene, 'unknown');
  assert.equal(notUnknown.value, false);
  const knownFalse = evaluateCondition('NOT %A% > 3', {
    ...ctx,
    bindings: { A: 1 },
  });
  assert.equal(knownFalse.kleene, 'true');
  assert.equal(knownFalse.value, true);
});

test('@FORK auto_merge defaults off and merges omit bookkeeping fields', () => {
  const implicit = compileLoreScriptForks('@FORK:quiet "look" {\n  focal: "NODE-A"\n  goal: "look"\n  max_rounds: 1\n  valkyries: [eir]\n}');
  assert.equal(implicit[0].autoMerge, false);
  const explicit = compileLoreScriptForks('@FORK:quiet "look" {\n  focal: "NODE-A"\n  auto_merge: true\n}');
  assert.equal(explicit[0].autoMerge, true);

  const odin = createEngine();
  odin.commands.card.create({
    actor: 'creator:odin',
    card: { nuid: 'NODE-A', title: 'Node A', sig: 'SYS', fields: { status: 'initial', secret_key: 'keep' } },
    mode: 'discovery',
  });
  const source = [
    '---',
    'lorescript: "5.0"',
    '---',
    '@FORK:quiet "look" {',
    '  focal: "NODE-A"',
    '  goal: "look"',
    '  max_rounds: 1',
    '  valkyries: [eir]',
    '}',
  ].join('\n');
  const forkRes = runValkyrieForkFromLoreScript(odin, source);
  assert.equal(forkRes.verdict, 'passed');
  assert.equal(forkRes.canonicalized, null);
  const fields = odin.store.getWorld('default').cards.get('NODE-A').fields;
  assert.equal(fields.status, 'initial');
  assert.equal(fields.secret_key, 'keep');
  assert.equal(fields.fork_goal_resolved, undefined);
  assert.equal(fields.fork_id, undefined);
  assert.equal(fields.odin_winning_branch, undefined);
  assert.equal(fields.odin_last_score, undefined);
});

test('fixed-point product {0.5 * 0.5} is 0.25', () => {
  const product = evaluateLoreScript('$P = { 0.5 * 0.5 }');
  assert.equal(product.versionMode, '5.0');
  assert.equal(product.bindings.P, 250);
  assert.equal(product.bindings.P / FIXED_SCALE, 0.25);

  const mixed = evaluateLoreScript('---\nlorescript: "4.0"\n---\n$Scale = { 1.5 * 4 }\n$Div = { 12 / 5 }');
  assert.equal(mixed.bindings.Scale, 6000);
  assert.equal(mixed.bindings.Div, 2);

  const ints = evaluateLoreScript('$BaseLatency = [10]\n$Budget = { $BaseLatency * 3 }');
  assert.equal(ints.bindings.Budget, 30);
});

function isTbd(value) {
  return value === TBD_SENTINEL;
}

test('parseAndEvaluateInteger preserves fixed-point scaling across decimal multiplication, division, and powers', () => {
  assert.equal(parseAndEvaluateInteger('0.5*0.5'), 250);
  assert.equal(parseAndEvaluateInteger('1.5 * 4'), 6000);
  assert.equal(parseAndEvaluateInteger('1.0 / 0.5'), 2000);
  assert.equal(parseAndEvaluateInteger('0.5 ** 2'), 250);
  assert.equal(parseAndEvaluateInteger('(-7 / 3) * 3 + (-7 MOD 3)'), -7);
});

test('undeclared LoreScript variable names emit explicit errors instead of 0 or [TBD]', () => {
  const res = evaluateLoreScript('$Bonus = { $Missing + 5 }');
  assert.equal(res.bindings.Bonus, undefined);
  assert.ok(res.errors.some((err) => err.type === 'formula_error' && err.reason === 'undeclared_variable'));
  assert.ok(res.diagnostics?.some((d) => d.code === 'LS3123' && d.severity === 'error'));

  const compiled = compileLoreScriptProgram('$Bonus = { $Missing + 5 }');
  assert.equal(compiled.ok, false);
});

test('mathParser throws explicitly on undeclared variables while syntax-only validation still passes', () => {
  assert.throws(() => parseAndEvaluate('Missing + 1', {}), /Undeclared variable/i);
  assert.throws(() => parseAndEvaluateInteger('Missing + 1', {}), /Undeclared variable/i);
  const res = parseMathExpression('Missing + 1', {});
  assert.equal(res.value, null);
  assert.match(String(res.error ?? ''), /Undeclared variable/i);
  assert.doesNotThrow(() => validateMathExpression('Missing + 1'));
});

test('Blocker 3: compileLoreScriptProgram emits LS3131 on malformed UIDs without throwing and planGoal breaks ties by code-unit', () => {
  const badUidDraft = compileLoreScriptProgram('@CHA:[Alice] (|uid: "BAD-UID"|)');
  assert.equal(badUidDraft.ok, false, 'Malformed UID must fail closed (ok: false) even in default mode');
  assert.ok(
    badUidDraft.conformance.diagnostics.some((d) => d.code === 'LS3131' && d.severity === 'error'),
    'Expected LS3131 error diagnostic for malformed explicit uid facet',
  );
  const badV4 = analyzeLoreScriptDocument('---\nlorescript: "4.0"\n---\n@CHA:[Alice] (|uid: "BAD-UID"|)');
  assert.ok(
    badV4.diagnostics.some((d) => d.code === 'LS3131' && d.severity === 'error'),
    'Expected v4 LS3131 error diagnostic for malformed explicit uid facet',
  );
  const badV5Reg = compileLoreScriptProgram('---\nlorescript: "5.0"\nworld: "!"\n---\n@ZZZZ:[Alice]');
  assert.equal(badV5Reg.ok, false, 'v5 malformed registration must fail closed in default mode');
  assert.ok(
    badV5Reg.conformance.diagnostics.some((d) => d.code === 'LS3131' && d.severity === 'error'),
    'Expected v5 LS3131 error diagnostic in default mode',
  );
  const badUidProg = compileLoreScriptProgram('@CHA:[Alice] (|uid: "BAD-UID"|)', { compileMode: 'strict' });
  assert.equal(badUidProg.ok, false);

  const badRegProg = compileLoreScriptProgram('---\nworld: "!"\n---\n@ZZZZ:[Alice]', { compileMode: 'strict' });
  assert.equal(badRegProg.ok, false);
  assert.ok(
    badRegProg.conformance.diagnostics.some((d) => d.code === 'LS3131' && d.severity === 'error'),
    'Expected LS3131 error diagnostic when provisional NUID derivation fails',
  );

  const res = planGoal({
    entityId: 'agent',
    cycle: { contractVersion: 1, id: 'c1', index: 1, seed: 1, elapsedMs: 0 },
    facts: { done: false },
    goal: { id: 'finish', desiredFacts: [{ fact: 'done', operator: 'equals', value: true }] },
    actions: [
      { id: 'a_act', cost: 1, preconditions: [], effects: [{ fact: 'done', operation: 'set', value: true }] },
      { id: 'B_act', cost: 1, preconditions: [], effects: [{ fact: 'done', operation: 'set', value: true }] },
      { id: 'A_act', cost: 1, preconditions: [], effects: [{ fact: 'done', operation: 'set', value: true }] },
    ],
  });
  assert.equal(res.ok, true);
  assert.equal(res.plan.steps[0]?.actionId, 'A_act');
});

test('Build 1 Honest Grader: canonicalJson uses code-unit order and speculative @FORK auto_merge never alters canonHash end-to-end', async () => {
  assert.equal(stableJsonStringify({ a: 1, B: 2, _: 3 }), '{"B":2,"_":3,"a":1}');

  process.env.ODIN_NO_LISTEN = '1';
  const serverMod = await import('../apps/observatory/server.mjs');
  const ingestMod = await import('../apps/observatory/server/ingestionEngine.mjs');
  const { resetIngestSession, getSessionEngine, getSessionCore, stopIdleHeartbeatScheduler } = serverMod;
  const { applyLoreScriptFromEntry } = ingestMod;

  resetIngestSession();
  try {
    const engine = getSessionEngine();
    engine.commands.card.create({
      actor: 'creator:odin',
      card: { nuid: 'NODE-A', title: 'Node A', sig: 'SYS', fields: { status: 'initial' } },
      mode: 'discovery',
    });
    engine.commands.card.create({
      actor: 'creator:odin',
      card: { nuid: 'NODE-B', title: 'Node B', sig: 'SYS', fields: { status: 'initial' } },
      mode: 'discovery',
    });
    engine.commands.link.create({
      actor: 'creator:odin',
      link: {
        id: 'lnk-base-1',
        sourceNuid: 'NODE-A',
        targetNuid: 'NODE-B',
        relationshipType: 'associates_with',
        isBidirectional: false,
      },
      mode: 'discovery',
    });
    const core = getSessionCore({ forceFullSync: true });
    const world = engine.store.getWorld('default');
    const stripCanonContent = () => stableJsonStringify({
      cards: Array.from(world.cards.entries()),
      links: world.links
        .map(({ id: _ignoredId, ...rest }) => rest)
        .sort((a, b) => stableJsonStringify(a) < stableJsonStringify(b) ? -1 : stableJsonStringify(a) > stableJsonStringify(b) ? 1 : 0),
    });
    const rawHashBefore = engine.queries.canonicalHash();
    const canonContentBefore = stripCanonContent();

    const sneakySource = [
      '---',
      'lorescript: "5.0"',
      '---',
      '[[NODE-A]] >>causal:triggers>> [[GhostTarget]]',
      '@SCOPE:NODE-A { state: open, clearance: public }',
      '@CONCEPT:ephemeral_guard {',
      '  concept_id: CONCEPT:ephemeral_guard.01',
      '  pos: noun',
      '  hypernym: entity.n.01',
      '  gloss: "Temporary guard test concept"',
      '}',
      '@FORK:sneaky "auto merge" {',
      '  focal: "NODE-A"',
      '  goal: "look"',
      '  max_rounds: 1',
      '  valkyries: [eir]',
      '  auto_merge: true',
      '}',
    ].join('\n');
    const exec = core.executeLoreScriptProgram(sneakySource, { commitConcepts: false });
    assert.equal(exec.program.ok, true);
    const materialized = applyLoreScriptFromEntry(core, exec, {
      actor: 'creator:odin',
      batchId: 'spec-guard-1',
      source: sneakySource,
      speculative: true,
    });
    assert.equal(materialized.forkResults.length, 1);
    assert.equal(materialized.persistedEdges, 0);
    assert.equal(materialized.createdCardNuids.length, 0);
    assert.equal(materialized.updatedBoundaryNuids.length, 0);
    assert.equal(materialized.conceptsCommitted.length, 0);

    assert.equal(engine.queries.canonicalHash(), rawHashBefore);
    assert.equal(stripCanonContent(), canonContentBefore);
  } finally {
    resetIngestSession();
    stopIdleHeartbeatScheduler();
  }
});

test('Build 1 Follow-up: repeated prose ingest across fresh sessions produces identical raw canonicalHash', async () => {
  process.env.ODIN_NO_LISTEN = '1';
  const serverMod = await import('../apps/observatory/server.mjs');
  const { resetIngestSession, runIngestion, getSessionEngine, stopIdleHeartbeatScheduler } = serverMod;

  const sampleProse = [
    'Captain Ilya inspected the brass lantern in Istanbul Harbour.',
    'The brass lantern hung inside the stone watchtower.',
    'Ilya recorded each signal in the watchtower ledger.',
  ].join(' ');

  const runOnce = async () => {
    resetIngestSession();
    const res = await runIngestion(sampleProse, {
      sourceDoc: 'replay-tripwire.txt',
      manageJob: false,
      createSourceBox: false,
    });
    assert.ok(res && Array.isArray(res.createdNuids) && res.createdNuids.length >= 1);
    const engine = getSessionEngine();
    const world = engine.store.getWorld('default');
    assert.ok(world.cards.size >= 2);
    assert.ok(world.links.length >= 1);
    return engine.queries.canonicalHash();
  };

  try {
    const hash1 = await runOnce();
    const hash2 = await runOnce();
    assert.equal(hash1, hash2);
  } finally {
    resetIngestSession();
    stopIdleHeartbeatScheduler();
  }
});
