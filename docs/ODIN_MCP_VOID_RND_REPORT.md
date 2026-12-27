# Odin Dual-Intent MCP Server & Stress-Test Audit — Official Report to Void R&D

**Date:** `2026-12-16`  
**From:** Syd & Antigravity  
**To:** Void R&D (**Cassius, Idris, Ondine, Quillon, Wren, Milo, Jayce, Tamsin**)  
**Branch / Build Commit:** `main` @ `77464c7`  
**Drive Port:** `ODIN development` (`18XW3DhsDLYrD58DroXmdG0hjfA3JAL1W`)

> [!NOTE]
> **Copyright Hygiene:** `cains-jawbone.txt` was used strictly in local test vaults (`testing`, `testing-ingest`) for Field Test #2 and remains excluded from git tracking (`AGENTS.md` §9). Verified build/test claims below reflect only `77464c7` under `--max-old-space-size=96 --max-semi-space-size=2`; **defects D1–D21 are open post-build findings** and are NOT claimed fixed in `77464c7`.

---

## 1. Executive Summary & Dual-Intent MCP Build (`@workspace/mcp`)

Build `77464c7` introduces `@workspace/mcp` (`packages/mcp/`), wiring Odin's 11-Pantheon Neuro-Cognitive Contextual LM (NCCLM) architecture into an external MCP host (Claude / Antigravity) across two explicit intents:

1. **Outward Intent — Symbiotic Cognitive Exocortex:**
   - **11 Pantheon Tools:** `odin_huginn`, `odin_muninn`, `odin_mimir`, `odin_yggdrasil`, `odin_lorescript`, `odin_norn`, `odin_valkyrie`, `odin_solver`, `odin_synthesis`, `odin_cortex`, and `odin_crucible` (`packages/mcp/src/tools/pantheonTools.ts`, `packages/mcp/src/tools/cognitiveTools.ts`).
   - **Profiles, Resources & Prompts:** Dynamic `lite` ↔ `full` tool profile switching (`notifications/tools/list_changed`), live `odin://` resources (including GBNF grammars and `odin://jobs/active`), and 5 workflow prompts (`packages/mcp/src/resources.ts`, `packages/mcp/src/prompts.ts`).
   - **MCP App & Transports:** Interactive SEP-1865 Hlidskjalf Studio MCP App (`ui://odin/hlidskjalf.html` in `packages/mcp/src/uiApp.ts`), Streamable HTTP `/mcp` route in Observatory (`apps/observatory/server/routes/mcpRoutes.mjs` mounted in `apps/observatory/server.mjs`), stdio CLI (`packages/mcp/src/cli.ts`), `.mcp.json.example`, and background job manager (`packages/mcp/src/jobManager.ts`).

2. **Inward Intent — Self-Forging Crucible & Data Sovereignty:**
   - **Two-Stage Refinery v2 & Calibration:** `packages/mcp/src/sindriCrucible.ts` records grounded vs hallucinated trajectories, runs entity masking via `SindriMaskSidecar` (`leakedRealIds=0` observed; `*.sidecar.local.json`, `crucible-staging*.jsonl`, `*.refinery-private.jsonl`, and `*.mcp-vault.lock` added to `.gitignore`), tracks 50-holdout decontamination, Rune Descent calibration (`predict` / `score_outcome`), 8-Sleep Forgetting Audit, and Transducer Sovereignty (`weaning_gauge`).
   - **Open Capture Policy Note (D19):** Training/DPO trajectory capture currently defaults to `optOut=false` on `sleep_step` with an explicit opt-out/purge toggle (`sleep_step` produced `train=94 dpo=7 leakedRealIds=0` in Field Test #2); Void R&D feedback is requested on whether MCP deployments should default capture to opt-in instead of opt-out.

### Honest Executive Verdict

Across two real-world stress tests (a ~19,641-node *Anatomy & Physiology 2e* textbook vault and an external-client adversarial stress test on *Cain's Jawbone*), Odin proved strong as a **Box-and-Lid memory store, graph navigator (`path`, `bfs`, `compare`), and exact AC-3 constraint solver**. In *Cain's Jawbone*, storing both AI narrator strands and verbatim poem continuations in the graph exposed **4 misattributed poem links** via `huginn compare`.

However, Odin **failed as an autonomous cognitive offloader** under external-agent load and exhibited **critical write-safety and provenance defects**:
- A read-only `muninn context` call silently mutated a card (`CJ-P041`) without journaling (**D1**).
- `mimir undo` reported `"Undid 6 change(s)"` on a link batch (`cj-links-verbatim`) while leaving all 6 links active in the graph (**D9**), and there is no link deletion API (**D10**).
- Every AI-authored MCP write was stamped `mcp_provenance_actor = "mcp:creator:odin"`, erasing the boundary between human/external-LM assertions and Odin's own computation (**D2**).
- Flagship reasoning/learning loops (`valkyrie tournament` **D11**, `solver bayes_voi` **D12**, `yggdrasil resolve_whisper` **D14**, `solver influence_diffuse`, `lorescript @QUERY:parents`) failed or were blocked under real use.

---

## 2. Field Test #1 Fixes Already Landed in `77464c7`

Prior to Field Test #2, a ~35-call initial test drive on a ~19,641-node *Anatomy & Physiology 2e* `default` vault surfaced several UX, traversal, and scaling bugs that are fixed and regression-tested in `77464c7` (`scripts/mcp-server.test.mjs`):

- **Bidirectional Huginn Traversal & Text Payloads (`pantheonTools.ts`, `opCatalogue.ts`):** Added a `WeakMap`-cached adjacency index (`getWorldAdjacencyIndex`), bidirectional traversal (`directionMode: 'both' | 'outgoing' | 'incoming'`), expanded `children` containment verbs (`includes`, `comprises`, `anchors`, `mentions`), excluded `Yggdrasil Root Anchor` (`ROOT_ANCHOR_NUID`) from intermediate `bfs`/`path` hops and `compare` shared neighbors, fixed Crucible `path` logging to record `@QUERY:path(src, dst)`, and surfaced resolved titles, NUIDs, and directional arrows in `content[0].text` across all 11 tools.
- **Non-Blocking Background Jobs & `O(N^2)` Fix (`jobManager.ts`, `hypothesisTournament.ts`, `mcpRoutes.mjs`):** Added `OdinMcpJobManager` (`job_status`, `job_list`, `job_cancel`, `odin://jobs/active`), automatically switching `valkyrie tournament` and `crucible sleep_step` to async execution on vaults `> 1500` cards, and bounded `scopedSet` in `packages/swarm/src/hypothesisTournament.ts` to the pre-ranked `forkWorld` (`maxForkCards: 500`) on large vaults.
- **Semantic Indexing, Source Dedup, Diagnostics & Domain-General Schemas (`headlessSession.ts`, `cognitiveTools.ts`, `sigClassifier.ts`, `templateRegistry.ts`):**
  - Fixed `reindexSemantics()` in `headlessSession.ts` to pass `card.title` rather than body prose as the indexed title.
  - Wired `weigh_evidence` to `extractNormalizedSourceHost` / `resolveQuarantinedSourceTier` (`sourceFamilies.ts`) for host/family deduplication (`nytimes.com` / `www.nytimes.com` collapse to 1 family) and scoped `next_best_clue` to query-relevant cards + 1-hop neighbors.
  - Fixed `token_metrics` to measure supplied `prose`/`query` text when `focalEntity` is omitted instead of falling back to the first card in the vault.
  - Added `isError: true` syntax diagnostics to `odin_lorescript` (`compile`, `lint`), `odin_norn` (`htn_decompose`), and `odin_solver` (`bayes_voi`); aligned schema docs with canonical `AGENTS.md` axes and domain-general `purpose` options.
  - Hardened `looksLikeSciencePersonalName` / `SCIENCE_TITLE_NON_PERSON_TERMS` in `sigClassifier.ts` against non-person biological/verb phrases (`Influence Osteoblasts`, `Only IgM`) and reframed legacy TTRPG gap questions via `isLegacyTabletopQuestionText` / `getDomainGeneralGapQuestion` in `templateRegistry.ts`.

---

## 3. Field Test #2: *Cain's Jawbone* Stress Test & Formal Audit (Open Defects D1–D21)

**Workload:** *Cain's Jawbone* (100 shuffled prose pages, 6 murders, 8 candidate narrator strands, literary/historical clues).  
**Vaults:** `testing` (~127 cards: 100 verbatim page Boxes `CJ-P001`…`CJ-P100` + AI Lids + 8 `STRAND *` cards + 2 claim cards + CSP links) and `testing-ingest` (12 representative pages ingested raw via `odin_yggdrasil` `ingest` with zero hand-authored Lids: 72 cards, 0 links, 71 whispers).

### 3.1 Attribution & Provenance Hygiene (**TEXT / CLAUDE / ODIN**)

Because Odin stamped every MCP write with `mcp_provenance_actor = "mcp:creator:odin"` (**D2**), contributions on `testing` were isolated via naming conventions, field suffixes (`*_claude`), tags (`prov:text-box`, `prov:claude-lid`, `prov:claude`), and `batchId`:

| Tag | Source | What Was Contributed |
|---|---|---|
| **TEXT** | Objective source prose | Verbatim page Boxes (`CJ-P001`…`CJ-P100`), checked on `P001`/`P041` via `open`; 6 verbatim poem/prose continuation links (`cj-links-verbatim-v2`). |
| **CLAUDE** | External AI interpretation | Lid summaries, `*_claude` fields, 8 narrator strand cards (`Dog`, `Poisoner`, `CafeDiarist`, `Eavesdropper`, `TrainReader`, `WillEmployer`, `Clairvoyant`, `HiredKiller`), 100 `narrated_by` links (`cj-narr-*`), 2 rival claim cards (`cj-claims-claude-001`), CSP ordering constraints, and unary disambiguation constraint (`P073 !-> P074`). |
| **ODIN** | System computation | AC-3 constraint propagation/solving (`cj-links-csp-claudeconstraint`, `cj-order-poisoner-csp`), graph traversal (`path`, `bfs`, `compare`), `weigh_evidence` source-family merging, Brier calibration (`pred-2-950`), `sleep_step` mutations (`sleep-269-1`, `sleep-71-1`), and Heimdall access enforcement (`cj-seal-test-001`). |

### 3.2 Key Experimental Results

- **AC-3 Ambiguous Prose Resolution (`solver csp_solve`):** On `P066`/`P073` ("hung round with") → `P067`/`P074`, AC-3 correctly reported 2 solutions under `all_different`, then reduced to 1 unique solution (`P066 → P074`, `P073 → P067`) after 1 AI constraint.
- **AC-3 Strand Ordering (`solver csp_solve`):**
  - *Dog* strand (10 pages, 12 `order_lt` constraints): exact 4 solutions (2 same-day ties).
  - *Poisoner* strand (13 pages, 14 `order_lt` constraints + `all_different`): `status=solved`, `solutions_up_to_4=2`, `arcChecks=1278` (`P091`/`P071` interchangeable). `huginn path` (`CJ-P059` → `CJ-P060`, `depth: 8`, `outgoing`) found the exact 8-hop mixed `precedes_csp` + `verbatim_continues_on` (`CJ-P086` → `CJ-P024`) chain.
- **Graph-Exposed Misattribution (`huginn compare`):** Once both AI narrator links (`cj-narr-*`) and poem links were in the graph, `compare` revealed that 4 of 6 initial continuation links joined different narrators (fixing `P012→P050` Pound, `P049→P013` Blake, `P023→P087` Masefield, `P086→P024` Yeats). **Important honesty note:** Odin's graph made the conflict visible, while `reconcile_canon` proposed 39 unhelpful relabels; the external AI spotted the mismatch. No built-in rule currently checks `"verbatim_continues_on implies same narrated_by"`.
- **Calibration & Audit (`odin_crucible`):** `deterministicRatio` moved from `8.4% (10/119)` to `11.4% (31/272)`; `pred-2-950` scored `true` (`brierMilli=2`, `eceMilli=50`); `forgetting_audit` returned `passed=true`, `replayIdentical=true`.
- **Heimdall Sealed Boundary Check (`testing`):** With `TEST Sealed Secret` (`boundaryState: "sealed"`, `clearance: "author-only"`, batch `cj-seal-test-001`), `asRole: "player"` was blocked on both `lid` and `open`, `creator` had full access, and `mimir undo` removed the test card cleanly.
- **Odin-Native `ingest` Comparison (`testing-ingest`):** Ingesting 12 pages without hand-authored Lids yielded 71 entity cards (`count=72`), **0 links**, and 71 fragment whispers (`"body as"`, `"as long"`, `"forty inch"`). Generic nouns (`man`, `girl`, `brother`, `watch` as `FAC / Organization`, `burst` as `INT / Place`) became cards, while `search "Trinder"` returned **0** hits despite ingesting `CJ-P053`.

### 3.3 Capability Scorecard

| Verdict | Tool / Action | Observed Evidence |
|---|---|---|
| **Reliable** | `mimir upsert_card` (Box/Lid), `huginn lid`/`open`/`count`/`parents`/`bfs`/`relations`/`compare`/`path` | Verbatim Box round-trip, `offsetChars` paging, `tbd=N` tracking, exact 13 Dog pages in `parents`/`bfs`, 8-hop `CJ-P059→CJ-P060` chain, `compare` shared neighbors. |
| **Reliable** | `solver csp_solve` | Ambiguous pair (2 → 1), Dog (4 solutions), Poisoner (`arcChecks=1278`, 2 solutions). |
| **Reliable** | `synthesis weigh_evidence` (mostly; see **D16**), `crucible predict`/`score_outcome`/`forgetting_audit`/`weaning_gauge`, Heimdall `asRole` clamping | Merged 2 `CJ-P100` submissions (`confidenceMilli=582`, `disputed=true`); `forgetting_audit` `passed=true, replayIdentical=true`; `asRole="player"` blocked on sealed card. |
| **Partial / Shallow** | `crucible sleep_step`, `solver next_best_clue`, `synthesis synthesize_ideas`, `muninn note`/`recall`, `cortex bdi_assert`/`bdi_view`, `muninn token_metrics` | `sleep_step` found `"Sir Paul Trinder"` and merged `"heads"` → `"head"`, but mutated canon directly (**D15**) and built doubled-title cards (**D21**), then stalled (`applied=0`, `scanned=0/113`); `next_best_clue` missed `CJ-P100`; `synthesize_ideas` clustered on provenance tags (`prov:claude`) and filler verbs (`think`, `take`) plus `dead≠living`; `recall` missed paraphrases; `bdi_view` omitted false-belief checks; `token_metrics` on P085 was 57% larger than prose. |
| **Failed / Blocked** | `mimir undo` (links), `valkyrie tournament`/`branch`, `solver bayes_voi`, `yggdrasil resolve_whisper`, `solver influence_diffuse`, `lorescript query`, `norn plan` | `undo` failed on links (**D9**); `tournament` returned `"No grounded claims matched"` ×5 variants (**D11**); `bayes_voi` rejected its own example (**D12**); `resolve_whisper` always blocked by Proprioception Gate (**D14**); `influence_diffuse` gave `0` to all non-seed nodes; `@QUERY:parents("STRAND Dog")` returned `0` vs `huginn parents` `14`; `norn plan` without `focalEntity` returned `0` steps on wrong strand. |

### 3.4 Complete Defect Register (D1–D21 — Open for Void R&D Triage)

| ID | Severity | Component | Finding & Impact |
|---|---|---|---|
| **D9** | **Critical** | `odin_mimir` (`undo`) | `undo` on link batch `cj-links-verbatim` reported `"Undid 6 change(s)"`, yet all 6 links remained active on cards and traversable via `huginn path`. (Card batch undos succeeded on `mcp-ingest-1-1`, `mcp-ingest-134-122`, and `cj-seal-test-001`.) |
| **D1** | **High** | `odin_muninn` (`context`) | Read-only `context` call mutated `CJ-P041` in place by adding `purpose: "writing"` and tag `writing` (even though `purpose: "analysis"` was passed). The mutation was **not journaled**, preventing `undo`. |
| **D2** | **High** | Provenance | All AI-authored MCP writes are stamped `mcp_provenance_actor = "mcp:creator:odin"`, preventing separation of external/AI inputs from Odin's own computation. |
| **D10** | **High** | `odin_mimir` (`link`) | No link deletion/retraction operation exists; setting `weightMilli: 0` updates weight while `huginn path` and `relations` still traverse the link. |
| **D11** | **High** | `odin_valkyrie` | `tournament` ignored `candidateWrites` and `maxScopeCards` across 5 attempts and always returned `"No grounded claims matched"`; `branch` returned `winner="none" score=0`. |
| **D12** | **High** | `odin_solver` (`bayes_voi`) | `@BAYES` parser rejected its own error-message syntax example (`@BAYES:rain ...`). |
| **D3 / D17** | **Med** | `odin_mimir` (`link`) | `axis` argument is not stored faithfully: `temporal` stored as `causal`; `epistemic` and omitted `axis` stored as `associative`. |
| **D4** | **Med** | `odin_huginn` (`search`) | Results are hard-capped at `12` even when `limit: 100` is passed (`"Henry"` appeared on 20+ pages but returned 12). |
| **D5** | **Med** | `odin_yggdrasil` (`ingest`) | Produced noisy/mistyped entity cards (`Call`, `Strange`, `passes`, `watch` as `FAC / Organization`, `burst` as `INT / Place`), missed key names (`Trinder` = 0 hits on `testing-ingest`), and created 0 source cards or entity-to-source links. |
| **D13** | **Med** | `odin_yggdrasil` | Undoing an `ingest` batch (`mcp-ingest-1-1`) removed cards from `huginn` but left its whispers orphaned on the Yggdrasil agenda with empty context. |
| **D14** | **Med** | `odin_yggdrasil` | `[Proprioception / Valkyrie Gate Rejected]` blocks every `resolve_whisper` call until component words exist in Yggdrasil, yet neither `mimir upsert_card` nor `yggdrasil ingest` populates the gate lexicon. |
| **D15** | **Med** | `odin_crucible` (`sleep_step`) | Mutates canon directly (`staged=0`) instead of staging proposals, injecting spurious links (`CJ-P001 allied_with valetudinarian`) and wrong SIG flips (`CJ-P003` → `ITM / Mundane Item`). |
| **D21** | **Med** | `odin_crucible` (`sleep_step`) | On `testing-ingest` (`sleep-71-1`), created doubled-title concept cards (`"CJ-P001 CJ-P001"`, `"CJ-P024 CJ-P024"`) and linked extracted entities to them instead of real source cards. |
| **D6** | **Low** | `odin_huginn` (`lid`) | Summaries truncate at ~180 characters in Lid text despite schema allowing `<= 240`. |
| **D7** | **Low** | `odin_mimir` (`upsert_card`) | Auto-generated NUIDs were inconsistent (`ODIN-DOC-CJP0x-..` vs `ODIN-DOC-N2..N20-FE-MCP`). |
| **D8** | **Low** | `odin_solver` (`csp_solve`) | Lacks binary/relational inter-variable constraints (e.g. `same_neighbor(A, B)`), forcing the calling AI to pre-digest relational rules into unary constraints. |
| **D16** | **Low** | `odin_synthesis` (`weigh_evidence`) | `CJ-P030#alt-reading` split into a separate source family from `CJ-P030`, and `trustTier: "model"` rendered as `user-note`. |
| **D18** | **Low** | `odin_huginn` (`lid`) | Card Lid display caps visible edges at ~8 without indicating more edges exist. |
| **D20** | **Low** | `odin_lorescript` | `[[A]]>>rel>>[[B]]` statements inside card `content` parse without creating graph edges. |
| **D19** | **Info** | `odin_crucible` | Refinery v2 capture runs by default (`optOut=false`) during `sleep_step` (`train=94 dpo=7 leakedRealIds=0` on `testing`). |

---

## 4. Verified Gate Snapshot (`77464c7`, No Benchmarks Run)

All verification ran under Odin's strict `--max-old-space-size=96 --max-semi-space-size=2` V8 heap budget (per `AGENTS.md` §4 & §7; no benchmarks executed):

| Check | Result | Notes |
|---|---|---|
| `node packages/core/scripts/purity-guard.mjs` | **Passed (`157 files ok`)** | Zero purity violations in `@workspace/core` |
| `node --test packages/core/scripts/purity-guard.test.mjs` | **3/3 passed** | Scanner invariant suite green |
| Workspace builds (`build:core`, `build:linguistics`, `build:swarm`, `build:store`, `build:play`, `build:mcp`) | **All 6 exit `0`** | Built cleanly under 96 MB heap |
| `npm run typecheck` (`tsc --noEmit`) | **Exit `0` (`0` errors)** | Full workspace TS check green |
| `npm run test:odin` (includes `scripts/mcp-server.test.mjs`) | **206 passed, 0 failed, 0 skipped** | Clean exit in ~96.8s (40 test files) |

---

## 5. Priority Remediation & Void R&D Routing

Recommended triage order before relying on Odin MCP for autonomous multi-step loops or Refinery training capture:

1. **Priority 1 — Graph Integrity & Read Safety (Idris / Wren):**
   - **D9 & D10:** Fix `mimir undo` on link mutations (`world.links` / `adjacencyCache` invalidation) and add an explicit link retract/delete action.
   - **D1:** Make `muninn context` strictly read-only (zero silent `purpose` field/tag writes).
   - **D2:** Separate caller/AI provenance (`actor` / `agent` parameter) from Odin's own internal writes (`sleep_step`, `reconcile_canon`), plus fix `mimir link` `axis` preservation (**D3 / D17**).
2. **Priority 2 — Grounded Reasoning & Syntax Parity (Cassius / Jayce):**
   - **D11 & D12:** Fix `valkyrie tournament` grounding so it evaluates `candidateWrites`, `maxScopeCards`, and claim cards, and fix `@BAYES` parsing against its documented example.
   - Diagnose `solver influence_diffuse` zero propagation, `lorescript @QUERY:parents` vs `huginn parents` mismatch, **D8** relational CSP constraints, and **D16** `#fragment` source-family grouping + `trustTier` display.
3. **Priority 3 — Yggdrasil Lexicon Bootstrap, Ingest Quality & Safe Sleep (Tamsin / Milo):**
   - **D14 & D13:** Provide a sanctioned way to seed core vocabulary through the Proprioception Gate and purge orphan whispers when an `ingest` batch is undone.
   - **D5, D15 & D21:** Fix `yggdrasil ingest` entity noise/source-card linking and force `sleep_step` to **stage** link/relabelling proposals by default (never mutating canon unreviewed or spawning doubled-title cards `"X X"`).
   - **D4, D6, D18, D20:** Honor `search` `limit` up to caller bounds, align Lid summary/edge overflow hints, and clarify LoreScript inline link compilation in card bodies.
4. **Priority 4 — Refinery & Sovereignty Sign-Off (Ondine / Quillon):**
   - Confirm whether **D19** (Refinery trajectory capture) should remain `optOut=false` with explicit toggle/purge (current default) or flip to explicit opt-in (`optInRequired=true`) given **D2**'s actor conflation risk (preventing raw unattributed caller text from contaminating SFT/DPO pools before **D2** lands).
