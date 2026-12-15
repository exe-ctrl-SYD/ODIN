# Odin Test Gate Manifest (`scripts/*.test.mjs`)

**Created:** Step 0 (`fix/textacy-brief`, base commit `93f3837`)  
**Policy:** Every test file in `scripts/` must be explicitly accounted for with an inclusion/exclusion reason.  
*(Note: `test:core` separately runs `packages/core/scripts/purity-guard.test.mjs` and `packages/core/scripts/core-engine.test.mjs`.)*

---

## 1. Frozen Gate (`npm run test:odin` — 36 Files: 36 Active, 0 Skipped)

| # | File | Tests | Loopback HTTP | Status | Reason |
|---|---|---:|:---:|---|---|
| 1 | `odin.test.mjs` | 39 | Yes | Active | Core kernel, FactArena, Huginn/Muninn, Knowledge Map & baseline integration tests (timing asserts replaced with replay bounds) |
| 2 | `lorescript-safety.test.mjs` | 9 | No | Active | LoreScript v5 parser, fixed-point math & `[TBD]` coercion safety |
| 3 | `ingestion-provenance.test.mjs` | 6 | No | Active | Chunked prose coverage, Unicode name folding, Monte Cristo baseline & provenance |
| 4 | `ingest-tightening.test.mjs` | 5 | Yes | Active | Sentence boundary tightening & narrator `I` separation |
| 5 | `research-papers-identity.test.mjs` | 4 | Yes | Active | Academic PDF hygiene & cross-document entity identity |
| 6 | `act-norn-registry.test.mjs` | 6 | No | Active | `@ACT` compilation, validation & Norn registration |
| 7 | `sleep-cycle.test.mjs` | 5 | Yes | Active | Adaptive 5-job sleep cycle, compounding & cold-storage roundtrip |
| 8 | `language-discovery-cold-storage.test.mjs` | 3 | No | Active | 9-POS taxonomy discovery & formal cold storage |
| 9 | `odin-benchmarks.test.mjs` | 7 | No | Active | Deterministic benchmark API contract verification |
| 10 | `dstar-rsp-gameai.test.mjs` | 4 | No | Active | Incremental D* Lite, RSP chemistry, smart objects & SO-ISMCTS |
| 11 | `valkyrie-duties.test.mjs` | 2 | Yes | Active | Valkyrie squad duties & Observatory concept staging |
| 12 | `task-tournament.test.mjs` | 3 | Yes | Active | Generality proof, source box hygiene & task lifecycle |
| 13 | `ingest-legitimacy.test.mjs` | 5 | Yes | Active | Domain pack defaults & axis preservation without duplicates |
| 14 | `sleep-anti-spiral.test.mjs` | 5 | Yes | Active | Sleep immune gate & hallucination rejection |
| 15 | `working-desk-attention.test.mjs` | 4 | No | Active | Working Desk fixed-point softmax, RSP coupling & Top-K slicing |
| 16 | `norn-smart-actions.test.mjs` | 5 | No | Active | Norn GOAP action chaining & smart-object selection |
| 17 | `provable-lorescript.test.mjs` | 4 | No | Active | LoreScript Promise Book, commit policy & verification |
| 18 | `rune-descent-calibration.test.mjs` | 2 | No | Active | ConceptHabitOverlay & calibration score convergence |
| 19 | `ymir-organ.test.mjs` | 3 | Yes | Active | Ymir FSM hand trace, dual queue secrecy & HTTP endpoints |
| 20 | `situational-cortex-gar.test.mjs` | 4 | Yes | Active | Situational Cortex learning, OOD damping, GAR 5-stage loop & Promise checks |
| 21 | `relationship-extraction.test.mjs` | 3 | No | Active | Equipment/architecture/biology triples, axis classification & non-reparenting |
| 22 | `cognitive-concepts.test.mjs` | 4 | No | Active | Inward-lookup-first, ExtrapolationLedger, `salience_attention`, OpCatalogue, EvidencePacket |
| 23 | `tag-actions-wiring.test.mjs` | 3 | Yes | Active | 18+ Tag Behavior Trees, link affordances, Ymir persistence & Observatory parity |
| 24 | `grammar-synset.test.mjs` | 5 | No | **Added in Step 0** | Core closed-class grammar synset completeness & Textacy POS precedence |
| 25 | `domain-pack.test.mjs` | 4 | Yes | **Added in Step 0** | Science vs. world-building domain-pack routing & Observatory ingest |
| 26 | `textacy-regression.test.mjs` | 6 | No | **Active (Step 1 Green)** | Step 1 acceptance: 20 plain English contraction/possessive/`building`/causal/*trading* sentences |
| 27 | `sleep-memory-step2.test.mjs` | 4 | Yes | **Active (Step 2 Green)** | Step 2 memory-crash gate: non-cloning `journal.count()`, frozen payloads, `cardAfter=null` updates, 350-card sleep RAM/hash, `78 MB` guard |
| 28 | `inward-lookup-step3.test.mjs` | 3 | Yes | **Added in Step 3** | Step 3 memory-first gate: coined card lookup with 0 LM calls, multi-word learn, passage-grounded LM prompts, empty-body `/api/learn-concept`, offline field fill |
| 29 | `textacy-unknowns-ledger.test.mjs` | 8 | Yes | **Active (Step 4 & Step 5 Green)** | Step 4 live extrapolation ledger + Step 5 provisional coined cards, neighbor-slot POS tagging, raw unknown gap scanner & `freezeLearning(true)` sleep/ingest guards |
| 30 | `textacy-verb-sig.test.mjs` | 4 | No | **Active (Step 6 Green)** | Step 6 acceptance: 30 misleading names verb-vote SIG (`30/30`) vs name-only (`16/30`) & most-common (`15/30`) baselines, world-pack body guard, re-SIG hysteresis/migration/`sigFlipLog`/`odin_sig_locked`, `category_guess` vs `is_a` separation |
| 31 | `odin-v1-hardening.test.mjs` | 8 | No | **Promoted (Post-Step 6)** | Atomic write, security & O(V+E) hardening checks |
| 32 | `neuro-cognitive-lm-bridge.test.mjs` | 2 | Yes | **Promoted (Post-Step 6)** | Propose-Verify-Refine mock LM flow & air-gap/BeliefLedger enforcement |
| 33 | `sleep-goap-telemetry.test.mjs` | 3 | Yes | **Promoted (Post-Step 6)** | STRIPS/GOAP planner budgets, telemetry disk/HTTP capture |
| 34 | `belief-ledger.test.mjs` | 3 | Yes | **Promoted (Post-Step 6)** | Independent-source weighting, rumor non-model corroboration & FactArena sleep sync |
| 35 | `task-modes-queue.test.mjs` | 1 | Yes | **Promoted (Post-Step 6)** | Learn/create/investigate task lifecycle & tool routing |
| 36 | `synset-lock.test.mjs` | 3 | Yes | **Promoted (Post-Step 6)** | Seed synset lock, proprioception reflex guard & unreviewed-provisional secondary senses |

---

## 2. Extended Suite (`npm run test:odin:extended` — 17 Deferred Test Files: 17 `green`, 0 `drifted`, 0 `dead`)

Audited and resolved under `--max-old-space-size=96 --max-semi-space-size=2` (`2026-12-14`, `42` passed, `0` failed):

| # | File | Result | B-Slice Label | Loopback HTTP | Reason / Audit Finding |
|---|---|---:|:---:|:---:|---|
| 1 | `card-affordances.test.mjs` | 2p/0f | **`green`** | Yes | Superseded in part by `tag-actions-wiring.test.mjs` & `norn-smart-actions.test.mjs` |
| 2 | `cartridge-mount.test.mjs` | 2p/0f | **`green`** | Yes | Disk cartridge mount/unmount E2E; heavy I/O best kept in extended gate |
| 3 | `chat-abstain.test.mjs` | 3p/0f | **`green`** | Yes | Chat abstention guard & live V8 `heapCapMB` check |
| 4 | `chat-loop.test.mjs` | 5p/0f | **`green`** | Yes | Resolved: `chatRoutes` prefers non-`CONCEPT:*` world cards for `focalNuid`, and `chat-loop.test.mjs` mock LM matches Step 3 `what is "<word>"` prompts |
| 5 | `chat-tools.test.mjs` | 1p/0f | **`green`** | Yes | Resolved: `chatRoutes` populates `primaryExpectedConcept` for freshly learned `concept_query` turns so `concept_gloss_drift` fallback returns verified gloss |
| 6 | `heartbeat-core.test.mjs` | 2p/0f | **`green`** | Yes | Contains 3 timing assertions (`elapsedMs < 1000`); scheduler latency test separated from deterministic gate |
| 7 | `incremental-sleep.test.mjs` | 4p/0f | **`green`** | Yes | Contains relative timing assertion (`incMs < fullMs`) |
| 8 | `ingest-cleanup.test.mjs` | 3p/0f | **`green`** | Yes | Ingest rollback & plural cleanup |
| 9 | `knowledge-first-ui.test.mjs` | 1p/0f | **`green`** | Yes | UI landing-route & lean `/api/state` check; belongs in Observatory UI suite |
| 10 | `live-graph.test.mjs` | 2p/0f | **`green`** | Yes | Contains timing assertion (`elapsedMs < 2000`); SSE graph streaming test |
| 11 | `norn-learning.test.mjs` | 4p/0f | **`green`** | Yes | Gap working-memory & learning stages; complements `norn-smart-actions.test.mjs` |
| 12 | `responsiveness.test.mjs` | 1p/0f | **`green`** | Yes | Contains 3 latency assertions (`elapsedMs < 1000`, `stopSettleMs < 2000`); non-deterministic under CPU load |
| 13 | `sleep-honesty.test.mjs` | 2p/0f | **`green`** | Yes | Resolved: Stage D2 Ymir step in `sleepAndSynthesis.mjs` respects `!capAfterB.anyGrowthCapHit` alongside D1 `canCreateCard` |
| 14 | `sleep-real-work.test.mjs` | 3p/0f | **`green`** | Yes | Resolved: aligned `whisperQueue.groupOrder` assertion with `synset_enrichment` tail position |
| 15 | `sleep-stability-blobstore.test.mjs` | 1p/0f | **`green`** | Yes | Cold blobstore offload regression |
| 16 | `tracery-questions.test.mjs` | 3p/0f | **`green`** | Yes | Connected-only Tracery curiosity question grammar |
| 17 | `valkyrie-squad-board.test.mjs` | 3p/0f | **`green`** | Yes | Squad board claim integration; overlaps `dstar-rsp-gameai.test.mjs` |

---

## 3. Practice-World Seal & Dump Verification

- **Dump CLI Harness:** `scripts/practice-world-dump.mjs` (`--prose <path> [--seal <SEAL.md>] [--out <dump.json>]`). Refuses to open any file named `key.md`.
- **Expected `prose.md` SHA-256 (per `textacy-fix-brief.md`):** `88634049688dd8dde0dfa980c11894a3e2ac172a3a75535522ea402268b042cc` *(not yet present locally; awaiting sealed drop from Void R&D in Drive)*.

---

## 4. Step 0 Baseline Replay Hashes & Counts

*Captured after Step 0 edits on branch `fix/textacy-brief`:*
- **Core Purity Guard (`node packages/core/scripts/purity-guard.mjs`):** `core purity guard: 153 files ok` (`purity-guard.test.mjs`: `3/3` passed)
- **Frozen Gate (`npm run test:odin`):** `144` passed, `0` failed, `3` explicitly step-gated scaffolds (`147` total tests across `28` test files)
- **Unified Core Stress Deterministic Bounds (`odin.test.mjs`):** `iterationsRun=200`, `treeNodesUsed=10`, `heapUsed=48.98 MB` (under 64 MB threshold inside 96 MB V8 heap)
- **Seeded Baseline Replay Hashes:** `canonHash=7824d718f617750b9cb947b22e1604a05aefdfd564732d8fa83f0a098e4611c9`, `ymirReplayHash=d0e79267`

## 5. Step 2 Memory Measurement & Frozen Gate Results

*350-card + 70-whisper + 1 sleep cycle seeded benchmark under `--max-old-space-size=96 --max-semi-space-size=2`:*
- **Pre-Step-2 Baseline:** `heapBeforeSleepMB = 32.83 MB`, `sleepElapsedMs = 314.4 ms`, `canonicalHash = 05e6cdd87ddbbe3dae3258c6b19efd11c6501aa4e68d13c44bc9a734f6188ffa`
- **Post-Step-2 Measurement (`node -e` parity run):** `heapBeforeSleepMB = 30.77 MB` (`-2.06 MB`), `sleepElapsedMs = 318.5 ms`, `canonicalHash = 05e6cdd87ddbbe3dae3258c6b19efd11c6501aa4e68d13c44bc9a734f6188ffa`
- **Post-Step-2 `sleep-memory-step2.test.mjs` (full 2-replay deterministic sleep test):** `heapUsed=40.16 MB`, `rss=100.06 MB`, `sleep=321.65 ms`, `canonicalHash = 64f89b24787817c44bb6644f3999adaebcc62c7c118de3a6ee8ef744dadee87e` (deterministic across replay & matches pre-sleep)
- **Step 2 Frozen Gate (`npm run test:odin`):** `154` passed, `0` failed, `2` future scaffolds skipped (`156` tests across `29` test files, `65.16s`)
- **Deep Clones Eliminated:** `0` `JSON.parse(JSON.stringify(...))` calls remain in `packages/core/src`, `packages/core-store-json/src`, or `packages/swarm/src`

## 6. Step 3 Memory-First Lookup & Frozen Gate Results

- **Core Purity Guard (`node packages/core/scripts/purity-guard.mjs`):** `core purity guard: 153 files ok` (`purity-guard.test.mjs`: `3/3` passed)
- **Step 3 Targeted Tests (`inward-lookup-step3.test.mjs`, `chat-abstain.test.mjs`, `cognitive-concepts.test.mjs`, `task-tournament.test.mjs`, `sleep-anti-spiral.test.mjs`):** `18` passed, `0` failed (`6.06s`)
- **Step 3 Frozen Gate (`npm run test:odin`):** `157` passed, `0` failed, `2` future scaffolds skipped (`159` tests across `30` test files, `72.55s`)
- **Observatory Integrity (`node --check apps/observatory/server.mjs` & `git diff --stat`):** exit code `0`, `472 insertions/deletions` (`+383/-89`), zero IDE truncation

## 7. Step 4 Live Prediction Loop & Frozen Gate Results

- **Core Purity Guard (`node packages/core/scripts/purity-guard.mjs`):** `core purity guard: 153 files ok` (`purity-guard.test.mjs`: `3/3` passed)
- **Step 4 Targeted Tests (`textacy-unknowns-ledger.test.mjs`, `lorescript-safety.test.mjs`, `cognitive-concepts.test.mjs`, `rune-descent-calibration.test.mjs`, `situational-cortex-gar.test.mjs`):** `23` passed, `0` failed, `1` Step 5 placeholder skipped (`2.77s`)
- **Step 4 Frozen Gate (`npm run test:odin`):** `161` passed, `0` failed, `2` future scaffolds skipped (`163` tests across `30` test files, `70.05s`)
- **Practice-World Dump CLI (`scripts/practice-world-dump.mjs --split-half`):** verified split-half dump generation (`sha256=f6423c0f...`, `sentences=4`) and clean refusal on `--prose .../key.md`
- **Observatory Integrity (`node --check apps/observatory/server.mjs` & `git diff --stat`):** exit code `0`, `765` insertions/deletions (`+640/-125`)

## 8. Step 5 Provisional Cards, Coined Nouns & Frozen Gate Results

- **Core Purity Guard (`node packages/core/scripts/purity-guard.mjs`):** `core purity guard: 153 files ok` (`purity-guard.test.mjs`: `3/3` passed)
- **Step 5 Targeted 96 MB Heap Suite (`textacy-unknowns-ledger.test.mjs`, `language-discovery-cold-storage.test.mjs`, `sleep-memory-step2.test.mjs`, `sleep-cycle.test.mjs`, `situational-cortex-gar.test.mjs`, `ymir-organ.test.mjs`, `textacy-regression.test.mjs`):** `33` passed, `0` failed (`4.43s`)
- **Step 5 Frozen Gate (`npm run test:odin`):** `165` passed, `0` failed, `1` future scaffold skipped (`textacy-verb-sig.test.mjs`; `166` total tests across `30` files, `70.40s`)
- **Observatory Integrity (`node --check apps/observatory/server.mjs` & `git diff --stat`):** exit code `0`, `+836/-129` (`apps/observatory/server.mjs`), `0` `JSON.parse(JSON.stringify(` deep clones in `core`/`core-store-json`/`swarm`

## 9. Step 6 Verb Votes on SIG & Final Frozen Gate Results

- **Core Purity Guard (`node packages/core/scripts/purity-guard.mjs`):** `core purity guard: 153 files ok` (`purity-guard.test.mjs`: `3/3` passed)
- **Step 6 30 Misleading Names Benchmark (`textacy-verb-sig.test.mjs`):** `verbVote = 30/30` vs `nameOnly = 16/30` and `mostCommon = 15/30`
- **Step 6 Targeted 96 MB Heap Suite (`textacy-verb-sig.test.mjs`, `textacy-regression.test.mjs`, `textacy-unknowns-ledger.test.mjs`, `sleep-cycle.test.mjs`, `ingest-tightening.test.mjs`, `domain-pack.test.mjs`):** `32` passed, `0` failed (`4.40s`)
- **Step 6 Final Frozen Gate (`npm run test:odin`):** `169` passed, `0` failed, `0` skipped (`169` total tests across all `30` active files, `72.71s`)
- **Package Builds & Observatory Check:** `build:core`, `build:store`, `build:play`, `build:linguistics`, `build:swarm`, and `node --check apps/observatory/server.mjs` all exit `0`

## 10. Post-Step-6 Team Quick Wins & Promoted Suites

- **Team Quick Wins Applied:** `#archer` `ammo`/`has_ammo` alignment (`tagActionBehaviors.ts`), `situationalCortex` wired into `runSingleSleepCycleStep` + `dryRun` freeze guard (`server.mjs`, `sleepCycle.ts`), Knowledge Map provisional dashed amber halo + `[PROV]` label/badge (`knowledgeMap.js`, `server.mjs`), rumor non-model corroboration promotion (`sleepCycle.ts`), and `tool_request` routing guard in `extractWhatIsOrLearnPhrase` (`server.mjs`).
- **Promoted 6 Deterministic Suites (`test:odin:extended` -> `test:odin`):** `odin-v1-hardening.test.mjs`, `neuro-cognitive-lm-bridge.test.mjs`, `sleep-goap-telemetry.test.mjs`, `belief-ledger.test.mjs`, `task-modes-queue.test.mjs`, `synset-lock.test.mjs`.
- **Full Gate (`npm run test:odin` — 36 files):** **`189` passed, `0` failed, `0` skipped** (`81.76s`); `test:core`: `23/23`; `tsc --noEmit`: `0` errors; `purity-guard`: `153 files ok`.

## 11. B-Slice Extended Suite Audit & Cleanup (`17 green / 0 drifted / 0 dead`)

- **Initial Audit (`13 green / 4 drifted / 0 dead`):** Identified 4 pre-existing drifted suites (`chat-loop`, `chat-tools`, `sleep-honesty`, `sleep-real-work`), all unrelated to the `server.mjs` modular split.
- **Resolved All 4 Drifted Suites (`2026-12-14`):**
  - `apps/observatory/server/routes/chatRoutes.mjs`: Prefer non-`CONCEPT:*` world cards over Yggdrasil dictionary stubs when choosing `focalNuid`, and populate `primaryExpectedConcept` on freshly learned `concept_query` turns so `concept_gloss_drift` returns the verified Yggdrasil gloss.
  - `apps/observatory/server/sleepAndSynthesis.mjs`: Gate Stage D2 (Ymir Organ step) on `!capAfterB.anyGrowthCapHit` alongside Stage D1 so capped vaults report `displayState: 'capped'`.
  - `scripts/chat-loop.test.mjs` & `scripts/sleep-real-work.test.mjs`: Updated mock-LM concept prompt regex (`what is "<word>"`) and `WHISPER_GROUP_DEFINITIONS` tail check (`synset_enrichment`).
- **Full Extended + Core Tripwire Gate (post-edit, `--max-old-space-size=96 --max-semi-space-size=2`):**
  - `npm run test:odin:extended` (17 files): **`42` passed, `0` failed, `0` skipped** (`38.44s` — **`17 green / 0 drifted / 0 dead`**).
  - `npm run test:odin` (36 files): **`189` passed, `0` failed, `0` skipped** (`78.31s`).
  - `npm run test:core`: **`23` passed, `0` failed** (`1.23s`); `npm run typecheck`: `0` errors; `purity-guard`: `153 files ok`.
