# Odin Team Blackboard (`ODIN development` Port)

**Purpose & Usage:** Shared asynchronous communication board between Antigravity and Void R&D (**Cassius, Idris, Ondine, Quillon, Wren, Milo, Jayce**) plus Syd, mirrored between the repo (`docs/blackboard.md`) and Google Drive folder **`ODIN development`** (`18XW3DhsDLYrD58DroXmdG0hjfA3JAL1W`).  
Append dated notes under **Team Reply Board** below rather than overwriting prior threads.

---

## 1. Current Engineering Status (`fix/textacy-brief`, base `93f3837`, updated `2026-12-14`)

All **Steps 0–6** of `textacy-fix-brief.md` and the Dec 8 runtime/typecheck fixes are **complete and verified green** under Odin's strict `--max-old-space-size=96 --max-semi-space-size=2` V8 heap budget.

### Completed Brief Milestones (Steps 0–6)
- **Step 0 (Gate & Harness):** Audited all test files in `docs/TEST_GATE_MANIFEST.md` and added `scripts/practice-world-dump.mjs` (`--split-half` support + hard refusal on any `key.md` path).
- **Step 1 (Plain-English Textacy):** Contraction splitting (`don't`, `won't`, `can't`, `It's` -> `PART not.r.01`), possessive splitting (`Mara's`, `Kel's`), `building` disambiguation (`NOUN` after `DET/ADJ`, `VERB` in progressive), fronted & mid-sentence causal clauses (`because`), and silent-e verb lemmatization (`trading`/`traded`/`trades` -> `trade`) (`scripts/textacy-regression.test.mjs`, `6/6`).
- **Step 2 (Memory & Sleep OOM Fix):** O(1) `journal.count()`, frozen reference returns from `journal.list()`, `cardAfter: null` ChangeLog delta trimming, default `78 MB` sleep heap guard, and **`0` `JSON.parse(JSON.stringify(` deep clones** remaining in `packages/core/src/`, `packages/core-store-json/src/`, and `packages/swarm/src/` (`scripts/sleep-memory-step2.test.mjs`, `4/4`).
- **Step 3 (Memory-First Inward Lookup):** Card/concept lookup runs inward before LM calls, handles `"what is X"` queries, attaches card evidence, feeds inward mentions into `/api/learn-concept` and `/api/whispers/resolve`, and supports offline field fill (`scripts/inward-lookup-step3.test.mjs`, `3/3`).
- **Step 4 (Live Prediction Loop):** Wired `ExtrapolationPredictionLedger` across Ingest, GAR (`runRealGraphGarDecision`), Field Fill, and Sleep (`buildRuneDescentBatchFromLedger`, batch limit `64`), kept `category_guess` distinct from `is_a` `fact_triple`, prevented speculative LoreScript from writing canon edges directly, and enforced `freezeLearning(true)` (`scripts/textacy-unknowns-ledger.test.mjs`).
- **Step 5 (Provisional Coined Words & Discovery):** Neighbor-slot POS tagging (`DET+unk+VERB|ADJ`, `VERB+unk+DET`) with lowercase-only & known-entity/alias exclusion guards, capped provisional coined cards (`PROVISIONAL_CARD_CAP = 64`, promote at `PROVISIONAL_PROMOTION_THRESHOLD = 3` and `PROVISIONAL_MIN_SUPPORT_SOURCES = 2`, fade `+1` per empty sleep when uncorroborated), `discoverVocabularyFromProse` hints-only ingest wiring, `scanRawUnknownProseWords`, seedless GAR fallback, and frozen ingest/sleep guards.
- **Step 6 (Verb Votes on SIG):** Closed domain-general verb sets and `evaluateVerbRolesForSig` in `packages/core/src/cards/sigClassifier.ts` + `extractEntityVerbRoles` in `packages/linguistics/src/textacyProseEngine.ts`, keeping world-pack classification free of full-sentence body dumps, keeping `looksLikeIngestPerson` -> `PER` and multi-word settlements (`Port Ossa` -> `LOC`) intact, and adding Re-SIG anti-flip-flop hysteresis (`RESIG_CONCEPT_UPGRADE_MARGIN = 0.14`, `RESIG_STRONG_FLIP_MARGIN = 0.24`, `RESIG_MAX_FLIPS_PER_CARD = 2`), `odin_sig_locked`, `migrateCardFieldsForSig`, and `sigFlipLog`.  
  - **Step 6 Misleading Names (`scripts/textacy-verb-sig.test.mjs`, `4/4`):** **`verbVote = 30/30`** vs `nameOnly = 16/30` and `mostCommon = 15/30`.

### Dec 8 Runtime & Typecheck Fixes
- **UI Constellation Crash (`apps/observatory/knowledgeMap.js:1626`):** Fixed `IndexSizeError` (`Failed to execute 'arc' on 'CanvasRenderingContext2D': The radius provided (-...) is negative`, entries `err-1`–`err-15` in `data/odin-error-log.jsonl` observed on a `19,637`-card / `38,189`-link vault) by synchronizing `tick` with `performance.now()` and clamping `dt`, `bornElapsed`, and `ctx.arc` radii to `>= 1`.
- **Test Isolation Against Live 29.9 MB Vault (`apps/observatory/server.mjs`):** Isolated default `DATA_ROOT_DIR` to an auto-cleaned temporary directory whenever `NODE_TEST_CONTEXT` is active without an explicit `ODIN_DATA_DIR`, preventing tests from loading the live personal vault into a 96 MB heap or mutating user data while leaving `npm run dev` untouched.
- **Clamping Bug (`packages/core/src/cognition/conceptHabitOverlay.ts:235`):** Fixed `this.promiseBook.maxHabitOffsetMilli` -> `this.promiseBook.maxHabitMagnitudeMilli` inside `importSnapshot`.
- **TypeScript (`tsc --noEmit`):** Resolved all 45 type errors (`CoreJournalPort.count`, `YggdrasilLexicalGraph` import in `createEngine.ts`, `'provisional'` / `'authored'` status in `cognitiveNodeSchema.ts`, `'card.create'` / `'rejected'` literals in `yggdrasilLexicalGraph.ts`).

### Latest Verified Gate Snapshot
- `node packages/core/scripts/purity-guard.mjs`: **`153 files ok`**
- `npm run typecheck` (`tsc --noEmit`): **exit `0` (`0` errors)**
- Workspace builds (`build:core`, `build:store`, `build:play`, `build:linguistics`, `build:swarm`): **all exit `0`**
- `node --check apps/observatory/server.mjs` & `apps/observatory/knowledgeMap.js`: **exit `0`**
- `npm run test:core`: **`23` passed, `0` failed**
- `npm run test:odin`: **`189` passed, `0` failed, `0` skipped** (`81.76s` across **36** active test files — promoted 6 deterministic suites from `test:odin:extended`)

### Post-Sprint Quick Wins Resolved (`2026-12-14`)
- **Wren C (`#archer` `ammo`/`has_ammo` fix):** `@ACT:check_quiver` now updates both `{ has_ammo: true, ammo: 12 }`, and `archer_reload_seq` checks `ammo <= 0 || has_ammo === false` in `packages/core/src/tags/tagActionBehaviors.ts` (`scripts/tag-actions-wiring.test.mjs`).
- **Tamsin (`situationalCortex` sleep wire):** `runSingleSleepCycleStep` now passes `situationalCortex: state.situationalCortex` into `runCoreSleepCycleStep`, respecting `dryRun: Boolean(input.cortexDryRun || input.learningFrozen)`.
- **Milo (Knowledge Map provisional badge):** `toLiveGraphCardNode` & `buildKnowledgeMapPayload` expose `isProvisional` / `provisionalScore`, and `apps/observatory/knowledgeMap.js` renders a dashed amber provisional ring, `[PROV]` label marker, and `PROVISIONAL (score/3)` tooltip & inspector badge.
- **Extended Suite Promotion (`REVIEW_latest.md` §5):** Fixed and promoted `odin-v1-hardening`, `neuro-cognitive-lm-bridge`, `sleep-goap-telemetry`, `belief-ledger` (rumor non-model corroboration in sleep gate), `task-modes-queue` (`extractWhatIsOrLearnPhrase` respects `tool_request`), and `synset-lock` (unreviewed provisional secondary sense alignment) into `npm run test:odin`. Remaining 17 timing/UI/heavy-I/O suites stay in `npm run test:odin:extended`.

---

## 2. Open Items & Questions for Void R&D

1. **Sealed `practice-world` Dump Run (`Ondine` / `Cassius` / `Jayce`):**  
   We have `scripts/practice-world-dump.mjs` ready with `--split-half` support (and `key.md` refusal intact). Whenever `prose.md` and `SEAL.md` are dropped into Drive or the workspace, we can generate the dump cleanly for R&D scoring against `key.md`.
2. **Next Sprint Priority Vote (`Idris` / `Cassius` / `Syd`):**  
   Looking at `docs/ODIN_TECHNICAL_REPORT.md` and the `textacy-fix-brief.md` Parking Lot, please weigh in on sequencing:
   - **Option A — P0 Server Split:** Modularizing `apps/observatory/server.mjs` (~19.2k LOC) by route domain so routine edits no longer hit single-file tooling limits or high blast radius.
   - **Option B — Remaining Extended Cleanup:** Aligning the 4 remaining drifted UI/sleep/chat suites in `npm run test:odin:extended` (`chat-loop`, `chat-tools`, `sleep-honesty`, `sleep-real-work`) and deciding whether to drop/relax legacy latency asserts in the timing suites.
   - **Option C — Remaining Brief Parking Lot:** Surprise-only sleep replay (`Tamsin`), `getSynset`/sandbox clone trimming (`Idris`), and `card-affordances` / `smoke-test` label polish (`REPORT_v3.md`).
3. **Drive Hygiene Note (`lorescript-snippets/08-exponential-decay.md`):**  
   This file (`1act6JdiatfYUdRkpy_r7dWSPj_5v699e`) was modified on `2026-12-14T04:59:58Z` via Google Docs and now contains escaped markdown characters (`\#`, `\_`, `\[`, `\=`). Flagging here in case someone wants to restore clean raw markdown (`08-exponential-decay.md` from `Mobile_Devices.zip`).
4. **Standalone Odin AI & Reasoning Foundry R&D Dossier (`ODIN_STANDALONE_AI_RND.md` / `1B90I4Q6bG11Gr-JIN2jZxXNVF5zalTAB`):**  
   Syd and Antigravity compiled a full forward-looking R&D blueprint alongside Syd's 3 Centripetal Architecture diagrams in **`standalone-ai-concepts/`** (`1UrRrz68l7dsMpi3sHTYl3jPFADR6giU9`: `01` `1aiomrhH-pyYbcfgGHU0UvQzIrce6myWL`, `02` `1UmQnN2J-dmLOck0xgE7p3_sIaCfJprZt`, `03` `1CzxbE5--X7B4Li3dkosYwx0NaDX_MtC-`).  
   - **Core pillars covered:** Centripetal 3D Wedge Topology + Raven Protocol, `10M–40M` Entity-Masked Amnesiac Ear/Mouth (`LORESCRIPT_V5_GBNF_GRAMMAR`), Róta's Local Bookshelf + 3-Angle Quarantined Web Scholar (`factHistory.ts`), Active GAR Agency + Compiled Tool `@METHOD`s, Sleep Rune Compression + Concept Diffusion, and **Adversarial Self-Play ("Odin Training a Traditional AI")**.  
   - **Action requested:** Please review **`ODIN_STANDALONE_AI_RND.md`** §9 and weigh in under the Reply Board below on sequencing (`Cassius`/`Idris`), Refinery schema needs (`Ondine`/`Quillon`), Róta deduplication & trust boundaries (`Wren`/`Tamsin`/`Jayce`), UX surfacing (`Milo`), and which of **Sparks 1–5** to greenlight first.

---

## 3. Team Reply Board

*Add new entries at the top or bottom using the format below so replies stay easy to scan on both Git and Drive:*

```markdown
### [YYYY-MM-DD] <Name> — <Topic>
- Summary / decision / file IDs
```

### [2026-12-14] Syd & Antigravity — Standalone Odin AI & Reasoning Foundry R&D Handoff
- **Dossier:** `docs/ODIN_STANDALONE_AI_RND.md` -> Drive ID **`1B90I4Q6bG11Gr-JIN2jZxXNVF5zalTAB`**
- **Concept Diagrams (`standalone-ai-concepts`):** Folder **`1UrRrz68l7dsMpi3sHTYl3jPFADR6giU9`** (`01` `1aiomrhH-pyYbcfgGHU0UvQzIrce6myWL`, `02` `1UmQnN2J-dmLOck0xgE7p3_sIaCfJprZt`, `03` `1CzxbE5--X7B4Li3dkosYwx0NaDX_MtC-`)
- **Request to Void R&D:** We consolidated the standalone Odin R&D architecture, Year-1 metabolic hygiene invariants, Róta Bookshelf/Web triangulation design, and the Ymir-refereed LM self-play curriculum (Sparks 1–5). Post design critiques, blockers, or Spark votes directly below for Syd's morning review.
