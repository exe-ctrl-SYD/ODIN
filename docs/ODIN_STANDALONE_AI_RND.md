# ODIN as a Standalone AI & Reasoning Foundry — Void R&D Architecture Dossier

**Author:** Syd (Architecture & Concept Diagrams) with Antigravity (Synthesis & Codebase Mapping)  
**Target Branch:** `fix/textacy-brief` (verified `189/189` green on `test:odin`, `153/153` core purity) | **Date:** 2026-12-14  
**Audience:** Void R&D (**Cassius, Idris, Ondine, Quillon, Wren, Milo, Jayce, Tamsin**)  
**Drive Port:** `ODIN development` (`18XW3DhsDLYrD58DroXmdG0hjfA3JAL1W`) | **Concept Visuals Folder:** `standalone-ai-concepts` (`1UrRrz68l7dsMpi3sHTYl3jPFADR6giU9`)

---

## 1. Executive Summary & Plain-English Rosetta Stone

Today's Odin (`v1` NCCLM kernel) already implements deterministic memory, sealed epistemic boundaries, integer cosine/salience Working Desk selection, GOAP/HTN planning, and sleep consolidation inside `@workspace/core`. Its Reaction-Spread-Polymerase (RSP) reaction kinetics and integer diffusion helpers also exist inside `@workspace/core` (passing the two-way 0 ppm Mass Audit in core tests), though RSP is **not** wired into the live Observatory loop yet. Its outer linguistic boundary still relies on rule-heavy prose extraction ([textacyProseEngine.ts](../packages/linguistics/src/textacyProseEngine.ts)) and optional calls to a borrowed loopback LLM (`127.0.0.1`) whose weights Odin neither owns nor co-adapts.

This dossier captures a full architectural synthesis for taking Odin from a **cognitive kernel with an external LM crutch** to a **true standalone, continually learning local AI**—and simultaneously using Odin's deterministic ground-truth engine as a **formal training foundry** for neural networks. **Core design rule:** *the small model only ranks or proposes; something exact always decides.*

### The Core Thesis in Three Plain-English Sentences
1. **The bottleneck in conventional AI:** Mainstream chatbots cram three completely different functions—linguistic fluency, encyclopedic factual memory, and causal/procedural reasoning—inside one giant frozen floating-point weight matrix, which is why they hallucinate under sparse weights, leak secrets across context boundaries, and stop learning the moment training ends.
2. **Odin's inversion ("Centripetal AI"):** Odin keeps auditable facts, source provenance, secrecy walls, and integer rules inside a deterministic symbolic kernel at the center, surrounded radially by specialized small neural and sensory-tool co-processors (`1M–40M` parameters) that plug into standard `LoreScript v5` / `Box & Lid` buses, with facts isolated in separate records and each co-processor separately versioned and rollbackable (habits, trust weights, and retrained wedges can still drift and are guarded by regression sets and Tamsin's 8-sleep forgetting check).
3. **The self-play reasoning foundry:** Because Odin's core tracks formal world state, sealed perspectives, `[TBD]` uncertainty, and verifiable consequences, it can procedurally generate unfairness-proofed investigative worlds and grade a traditional neural model deterministically—acting as a **practice ground with exact grading for investigating Odin-made mysteries**, using far fewer human labels (not none) plus a sealed human-written holdout to test transfer and guard against model collapse.

### Norse-to-Engineering Rosetta Table

For fast cross-team orientation across R&D tracks, every Norse subsystem maps directly to verified modules in the repository:

| Odin Name | Engineering Component | Primary Repo Path | Role in Standalone Architecture |
|---|---|---|---|
| **Odin Core** | `UnifiedCognitiveCore` & `FactArena` | [unifiedCore.ts](../packages/core/src/cognition/unifiedCore.ts), [arena.ts](../packages/core/src/cognition/arena.ts) | Deterministic integer-SoA symbolic kernel; zero external network/DOM deps (`96 MB` heap target). |
| **Box & Lid (UCS)** | Cards + 5-Pillar `CognitiveNodeView` | [cognitiveNode.ts](../packages/core/src/cognition/cognitiveNode.ts), [extractUniversalContainer.ts](../packages/core/src/ucs/extractUniversalContainer.ts) | Raw source/code in Box; normalized `identity`, `state`, `boundary`, `topology`, `kinetics` on Lid. |
| **Huginn & Heimdall** | `DirectedGraphIndex`, `GraphWalk`, `chokePoint` | [graphWalkEngine.ts](../packages/core/src/knowledge/huginn/graphWalkEngine.ts), [chokePoint.ts](../packages/core/src/knowledge/huginn/chokePoint.ts) | Multi-hop traversal, `@QUERY` execution, and fail-closed downward secrecy/seal enforcement. |
| **Muninn** | `@LORE_CONTEXT 1`, `WorkingDesk`, `EvidencePacket` | [muninnMemoryCompiler.ts](../packages/core/src/knowledge/muninn/muninnMemoryCompiler.ts), [workingDesk.ts](../packages/core/src/cognition/workingDesk.ts), [evidencePacket.ts](../packages/core/src/knowledge/muninn/evidencePacket.ts) | Assembles bounded `top-K` working horizons and verifiable proof slices (`salience_attention`). |
| **Mimir** | Journal, Body Blobs & `BeliefLedger` | [journal.ts](../packages/core/src/time/journal.ts), [factHistory.ts](../packages/core/src/cognition/factHistory.ts) | Hash-chained audit log + 6-tier provenance (`peer-reviewed` down to `model`), `disputed` tracking. |
| **Yggdrasil** | `YggdrasilLexicalGraph` | [yggdrasilLexicalGraph.ts](../packages/core/src/cognition/yggdrasilLexicalGraph.ts) | Fractal word/synset-to-world concept tree; host for cross-world abstractions & habits. |
| **Norn** | GOAP/HTN Planner & Tag Behavior Trees | [nornEngine.ts](../packages/core/src/intent/norn/nornEngine.ts), [actionRegistry.ts](../packages/core/src/sim/actionRegistry.ts) | Goal planning, compiled `@ACT`/`@METHOD` skills, learned action costs, drive selection. |
| **RSP** | Kinetic Equilibrium Engine | [rspKineticsEngine.ts](../packages/core/src/sim/rsp/rspKineticsEngine.ts), [metacognitiveRsp.ts](../packages/core/src/cognition/metacognitiveRsp.ts) | Activation energy, inhibitors, catalysts, ambient load; acts as core wake/routing threshold. |
| **Valkyries** | Disposable Speculative Branch Swarm | [packages/swarm/src/index.ts](../packages/swarm/src/index.ts), [valkyrieDuties.ts](../packages/swarm/src/valkyrieDuties.ts) | Forked sandboxes (**Freya** Arbiter, **Skuld**, **Sigrún**, **Brynhildr**, **Róta**, **Eir**); zero direct live-canon writes. |
| **Ymir** | Curiosity Drive & Sandbox Proposer | [ymirOrgan.ts](../packages/core/src/cognition/ymirOrgan.ts), [ymirSandbox.ts](../packages/swarm/src/ymirSandbox.ts) | Turns `[TBD]` gaps and miscalibration into candidate rules/hypotheses gated by `PromiseBook`. |
| **Rune Descent & Habits** | Prediction Error + `ConceptHabitOverlay` | [runeDescent.ts](../packages/core/src/cognition/runeDescent.ts), [conceptHabitOverlay.ts](../packages/core/src/cognition/conceptHabitOverlay.ts) | Capped integer credit assignment along journaled paths + `#9` calibration & concept priors. |
| **Situational Cortex / GAR** | Associative Cortex & 5-Stage Narrowing | [situationalCortex.ts](../packages/core/src/cognition/situationalCortex.ts), [garEngine.ts](../packages/core/src/knowledge/huginn/garEngine.ts) | Non-destructive hypothesis pockets + expected-gain scoring (planned **`nextBestClue`** split-for-cost picker in Spark 2). |
| **Training Refinery** | SFT/DPO Verified Trajectory Exporter | [packages/swarm/src/index.ts](../packages/swarm/src/index.ts) (`exportSwarmTrainingTrajectories`) | Exports verifier-graded `chosen` vs `rejected` episodes as anti-collapse training traces. |

---

## 2. Centripetal AI — Syd's 3D Radial Architecture

Mainstream neural architectures place a **100-layer sequential transformer at the center** and bolt fragile prompt rules, RAG vector lookups, and regex filters around the outside. Syd's three architectural diagrams invert that topology completely into **Centripetal AI**: the deterministic symbolic kernel is the hub, and neural/tool circuits live on radial spokes around it.

### Reference Concept Diagrams
1. **Bi-Hemisphere Deterministic Core:** [01-bi-hemisphere-deterministic-core.jpg](assets/standalone-ai-concepts/01-bi-hemisphere-deterministic-core.jpg) (Drive ID: `1aiomrhH-pyYbcfgGHU0UvQzIrce6myWL`)
2. **Spherical Modular Wedge Architecture:** [02-spherical-modular-wedge-architecture.jpg](assets/standalone-ai-concepts/02-spherical-modular-wedge-architecture.jpg) (Drive ID: `1UmQnN2J-dmLOck0xgE7p3_sIaCfJprZt`)
3. **Radial Heterogeneous Micro-Organs:** [03-radial-heterogeneous-micro-organs.jpg](assets/standalone-ai-concepts/03-radial-heterogeneous-micro-organs.jpg) (Drive ID: `1CzxbE5--X7B4Li3dkosYwx0NaDX_MtC-`)

*(Note: Per Syd's framing, these diagrams express structural topology rather than literal diagram label typography.)*

```mermaid
flowchart LR
  subgraph Afferent["Blue Afferent Rim (Perception & Encoding)"]
    IN["Raw Inputs (Text, Code, Web, Audio, Logs)"] --> RIM["Outer Encoders / Convolutions / SSM Sensors"]
    RIM --> MEM["10M-40M Amnesiac Ear (GBNF -> LoreScript v5)"]
    MEM --> KG["Candidate Box & Lid + Provenance Staging"]
  end

  KG --> GATE["Heimdall Secrecy Wall & PromiseBook Gate"]
  GATE --> CORE["ODIN DETERMINISTIC CORE (96 MB Integer Arena + Norn + RSP)"]

  subgraph Efferent["Orange Efferent Rim (Intuition, Simulation & Expression)"]
    CORE --> ATTN["Muninn Top-K Desk + AlphaZero Policy Heads"]
    ATTN --> FORK["Valkyrie / Ymir Sandbox Verification"]
    FORK --> DEC["Pointer-Locked Efferent Mouth & Tool @ACTs"]
    DEC --> OUT["Verified Outputs, Probes & Apprentice Questions"]
  end

  OUT -->|"Verified Reality Surprise (Rune Descent)"| CORE
```

### Architectural Consequences of the Three Visuals

- **Visual 1 — Bi-Hemisphere Centripetal/Centrifugal Loop:** Signals travel *inward* (blue hemisphere: `Inputs -> Encoders -> Rules -> Knowledge Graph -> State Engine -> Odin Core`) and *outward* (orange hemisphere: `Core -> Micro-Attention -> Generative / Action Layers -> Outputs`), feeding back into memory as verified observations. There is **no direct neural `Input -> Output` shortcut** bypassing [chokePoint.ts](../packages/core/src/knowledge/huginn/chokePoint.ts), [commitPolicy.ts](../packages/core/src/lorescript/v5/commitPolicy.ts), or [promises.ts](../packages/core/src/lorescript/v5/promises.ts).
- **Visual 2 — The 3D Sphere & Detachable Cognitive Wedges:** Instead of a monolithic sequential stack where tuning one domain damages unrelated skills, cognition is organized as dockable 3D wedges arranged equidistantly around the Core. Every wedge owns:
  1. Outer sensory/tool connectors on the shell crust;
  2. Domain-specific micro-circuits and local working overlays in the mantle; and
  3. A standardized `Box & Lid` + `OpCatalogue` socket into `@workspace/core`.
  A broken, outdated, or untrusted wedge (e.g., an experimental Web Scout wedge or a third-party compiler wedge) can be quarantined in a Valkyrie fork or rolled back while facts remain isolated in separate records (co-processor habits, trust weights, and retrained wedges can still drift, measured by regression sets and the 8-sleep forgetting check).
- **Visual 2 Corollary — "The Raven Protocol" (Sharing Wedges Without Weight Merging):** Because every radial wedge speaks deterministic `LoreScript v5` + `BeliefLedger` + `PromiseBook` on its inner socket, two independent Odin instances with different local micro-weights can still trade verified **Domain/Skill Wedges**: strip private/sealed card identities via `chokePoint.ts`, export the structural wedge (`@METHOD`s, `@CONSTRAINT`s, synset overlays), and let the receiving Odin verify and mount it through `SleepImmuneGate` ([sleepCycle.ts](../packages/core/src/cognition/sleepCycle.ts)).
- **Visual 3 — Heterogeneous Neural Micro-Circuits Subordinated to the Core:** Conventional LLMs use expensive $O(N^2)$ full self-attention for everything. Visual 3 splits neural compute into tiny specialized `1M–20M` circuits matched to each problem's geometry:
  - **Convolutions (outer rim):** Cheap shift-invariant motif detectors over byte streams, log spikes, spatial patches, or 2-hop graph neighborhoods.
  - **Recurrent / State-Space Nodes (`SSM` / Liquid / `@FSM` hybrids):** Continuous $O(1)$-memory stream trackers watching workspace edits, sensors, or web feeds while the `96 MB` Core rests. When a rim node's urgency crosses `RSP` activation energy ([rspKineticsEngine.ts](../packages/core/src/sim/rsp/rspKineticsEngine.ts)), RSP serves as a candidate wake gate once its mass-balance audit passes at `0 ppm`.
  - **Micro-Attention Heads:** Operating *only* across Muninn's `top-K` (`16–64`) Cognitive Nodes on the Working Desk ([workingDesk.ts](../packages/core/src/cognition/workingDesk.ts))—orders of magnitude smaller and cleaner than 128k-token raw text attention.
  - **Small Policy & Value Ranker Heads:** Docked radially to `Norn` ([nornEngine.ts](../packages/core/src/intent/norn/nornEngine.ts)) and `Huginn` ([huginnNavigator.ts](../packages/core/src/knowledge/huginn/huginnNavigator.ts)). Given a compact integer sketch of the Working Desk and current goal, the head ranks candidate branches for deterministic System-2 GraphWalk/GOAP to verify and check (latency to be measured on target hardware).
  - **Encoders & Generative Decoders:** Pinned strictly to perceptual ingress and expressive egress.

---

## 3. Pillar I — The "Intentional Amnesia" Micro-Transducer (`10M–40M` Integer Ear & Mouth)

Why do conventional small LMs still need `1B–7B` parameters? Because ~90–95% of their capacity goes toward storing trivia (geography, celebrities, API parameter lists) in diffuse floating-point matrices. **Inside Odin, memorizing world facts inside neural weights is counterproductive contamination.**

### Design of the Amnesiac Language Membrane
- **Physical Footprint:** `10M–40M` parameters quantized to `Int8` or ternary `{-1, 0, +1}` (BitNet / [LLM_ASM_LESSONS](C:/Users/DsyD2/.gemini/antigravity/brain/92ee7f2d-ec80-4584-9726-f0c7c2d66266/scratch/Mobile_Devices/LLM_ASM_LESSONS.md) integer discipline), memory-mapped read-only **outside** V8's `96 MB` symbolic heap so deterministic runtime execution never loses heap headroom.
- **Forcing Intentional Amnesia During Training (Entity Masking):** Every training example replaces concrete world nouns and proper entities with typed structural placeholders (e.g., `"The quorvane drifted into Port Ossa while Mara watched"` $\rightarrow$ `"The ENT_1 drifted into LOC_2 while PER_3 watched"`). Masking concrete nouns removes most memorizable world trivia (how much phrasing and placeholder structure a model still memorizes is measured with planted canary names), focusing capacity on clause attachment, passive/active polarity, negation, modality (*observed vs rumored vs hypothetical*), coreference, and natural phrasing.
- **Afferent Ear (`Text / Docs -> LoreScript v5`):** Constrained at decode time via [gbnfGrammar.ts](../packages/core/src/lorescript/v5/gbnfGrammar.ts) (`LORESCRIPT_V5_GBNF_GRAMMAR` and `buildOpCallGbnfGrammar`), forcing syntactically valid candidate `Box/Lid` updates, directional links (`>>rel>>`, `<<rel<<`, `<<rel>>`), epistemic tier tags, and explicit `[TBD]` markers—eliminating manual regex grammar whack-a-mole in [textacyProseEngine.ts](../packages/linguistics/src/textacyProseEngine.ts) without importing external chatbot facts.
- **Efferent Mouth (`Verified Proof Packet -> Prose`):** Consumes Muninn's `@LORE_CONTEXT 1` horizon, the exact Huginn proof path, open `[TBD]` sentinels, and RSP mood (`skepticism`, `confidence`, `load`) through **pointer-locked decoding**: every named entity or factual edge emitted must bind to a verified ID in the input packet, or trigger an honest abstention.

---

## 4. Pillar II — Róta's Library & Multi-Angle Web Scholar Organ

A standalone AI cannot grow on closed static vaults alone; without books, documentation, or internet access, Odin lacks raw material to learn about domains outside its initial seed. Yet naive web-scraping RAG turns LLMs into SEO-parroting bluffers and opens catastrophic **prompt-injection** vulnerabilities.

Because [factHistory.ts](../packages/core/src/cognition/factHistory.ts#L18-L80) already models structured `SOURCE_TRUST_TIERS` (`peer-reviewed` > `textbook` > `report` > `user-note` > `rumor` > `model`), `independentSourceId`, `stance: 'support' | 'contradict'`, and `competingValues`, Odin already possesses a researcher's epistemological skeleton—it only needs shelves and a triangulating scout.

### The Triangulating Scholar Workflow
1. **Inward Memory First -> Explicit Study Queue:** Matching Step 3's inward-first resolution order, Odin exhausts vault mentions before researching externally. Unresolved `GlossClosureGap`s, `RawUnknownWordGap`s ([epistemicGapScanner.ts](../packages/core/src/knowledge/huginn/epistemicGapScanner.ts)), missing mechanisms (`[TBD]`), and `disputed` claims populate **Róta's Study Queue**.
2. **Two Knowledge Shelves:**
   - **Shelf A — Offline Reference Bookshelf (Zero Network Required):** Mount local SQLite/ZIM corpora (Wiktionary, WordNet, offline Wikipedia/OpenStax extracts, RFCs, language docs, local `library/` PDFs/Markdown) tagged at `'textbook'` or `'report'` tiers. Odin can educate itself fully air-gapped.
   - **Shelf B — Opt-In Multi-Angle Web Scout:** When explicitly enabled online, Róta enforces **triangulation**—minimum three distinct query angles per target question:
     - *Primary / Definitional Angle:* Official docs, standards bodies, papers, reference encyclopedias (`'textbook'` / `'peer-reviewed'` / `'report'`).
     - *Independent Second Source:* Separate domain/author lineage checking the primary claim.
     - *Adversarial Counter-Angle:* Targeted search for limitations, edge cases, failure reports, or opposing syntheses (*`"X limitations"`, `"X vs Y"`, `"criticisms of X"`*) to block confirmation bias.
3. **Structural Prompt-Injection & Echo-Chamber Immunity:**
   - **No prompt-stream execution:** Conventional AI agents mix instructions and web pages inside one token window, letting malicious HTML hijack tool execution. In Odin, external pages are parsed inside a quarantined fork into **passive `provisional: true` Box/Lid claims** stamped with source URL, retrieval time, and byte spans—never entering executable instruction context.
   - **Source-Family Deduplication (`evaluateSourceFamilyCorpus`):** Legacy direct-file ingest counts canonicalized URLs or filenames (`2–3` distinct addresses/files, collapsing explicit `'copy'` markers), whereas the docked `Spark 4` outer adapter ([sourceFamilies.ts](../packages/linguistics/src/sourceFamilies.ts), frozen `600` milli threshold) uses 5-word shingles, MinHash, and claim fingerprints so repeat copies collapse into one `independentSourceId` (`'rumor'`) inside `BeliefLedger`. Promotion in `sleepCycle.ts` (`SleepImmuneGate`) honors `BeliefLedger` source-family counts rather than letting raw document counts outvote families, while true splits remain `disputed: true` with `competingValues` and lone `model` contradictions log `modelDisagreementCount` without overturning non-model consensus.
4. **Calibrated Source Reliability & Mentor Escalation:** Concept #9 calibration tallies can score which domains/authors consistently survive downstream verification vs trigger contradictions. When Shelf A + 3-angle Web Scout still hit deadlock or a sharp factual split, Róta surfaces **one surgical apprentice question** to the human user—resolving cleanly as an explicit `'user-note'` lesson rather than a guess.
5. **Purity & Air-Gap Compliance:** `@workspace/core` never imports `fetch` or network APIs, and local loopback LMs stay locked to `isLoopbackEndpoint()`. All external search/fetch lives in an opt-in outer adapter (e.g. `@workspace/research`) behind a hard **Online Research On/Off** Observatory switch, domain allow/block lists, and strict token/byte budgets.

---

## 5. Pillar III — Active Epistemic Agency, Tool Muscle Memory & Perceptual Retinas

Passively ingesting text takes trillions of tokens because passive readers cannot run experiments. Real agents collapse uncertainty quickly by poking the world and observing consequences.

- **Generalizing GAR Stage 4 Into Waking Epistemic Agency:** Building on the existing scoring primitives in [situationalCortex.ts](../packages/core/src/cognition/situationalCortex.ts) and [garEngine.ts](../packages/core/src/knowledge/huginn/garEngine.ts), a planned **`nextBestClue`** picker (Spark 2; the picker combining them isn't built yet) will score unread probes by **expected hypothesis-pocket split per cost** across surviving candidate pockets. Generalizing this turns active information-gathering into Odin's primary problem-solving loop: build an initial Box/Lid hypothesis space with explicit `[TBD]` sinks, rank candidate probes (`AST parse`, `unit test`, `deterministic constraint check`, `open sealed file`, `surgical user question`) by expected pocket-collapse per cost, and log every probe result back at `observed` trust (`BeliefLedger`) as zero-sycophancy Reality Surprise.
- **Tools as Compiled Norn Cartridges (Not Prompt Bloat):** Conventional tool-using agents stuff JSON tool schemas into context on every turn and re-derive multi-step workflows from scratch forever. Inside Odin, external tools (filesystem/compiler/test runners, Python/math solvers, web scout, container inspection) are registered as formal `@ACT` descriptors ([actionRegistry.ts](../packages/core/src/sim/actionRegistry.ts)) with preconditions, postconditions, failure modes, and dynamically tuned integer costs. Over repeated sleep consolidation, reliable `5–10`-step tool chains compile into reusable `@METHOD` macros and `@CONSTRAINT` guards—executing via deterministic GOAP/BT reflexes with sub-millisecond dispatch.
- **Peripheral Sensory Tools as Retina & Cochlea:** Odin's core never needs raw pixel matrices or waveforms in its `96 MB` heap. Lightweight peripheral extractors (AST structural indexers, OCR/vision scene-graph taggers, Whisper-tiny audio transcribers, workspace telemetry watchers) emit typed afferent frames into [sensoryProprioception.ts](../packages/core/src/cognition/sensoryProprioception.ts), placing images, diagrams, voice, and live repositories natively onto `Yggdrasil` and `spatialGraph` as inspectable Boxes & Lids.

---

## 6. Pillar IV — Sleep-Time "Rune Compression," Lateral Dreaming & World Simulation

Tuning scalar edge priors (`ConceptHabitOverlay`) is analogous to tuning synaptic weights. Becoming genuinely creative and abstract over time requires three higher-order sleep capabilities operating under `PromiseBook` proofs:

1. **Cross-Domain Program Induction ("Rune Compression"):**
   - Every nontrivial solved problem leaves a complete **provenance subgraph** and rejected decoy trace in Mimir's journal.
   - During deep sleep, **Ymir** ([ymirOrgan.ts](../packages/core/src/cognition/ymirOrgan.ts)) mines recurring proof subgraphs across *distinct worlds or tasks* via structural anti-unification—for instance discovering that *"upstream contaminated well feeding three sick settlements"* shares identical directed topology and choke-point dynamics with *"corrupted shared config breaking three dependent services."*
   - Ymir strips world-specific entity IDs, compiles the shared causal motif into a candidate **Provable LoreScript `@METHOD` / `@CONSTRAINT` schema ("Rune")** pinned to `Yggdrasil`, and commits it **only if** (a) every invariant in [promises.ts](../packages/core/src/lorescript/v5/promises.ts) passes, (b) `Huginn` confirms zero cross-observer secret leaks, (c) replay strictly improves Minimum Description Length (MDL) on past episodes, and (d) held-out verification does not regress.
2. **Seeded Dream Proposer Inside Ymir (Controlled Lateral Dreaming):**
   - Conventional generative models excel at lateral association; symbolic planners get trapped in local minima. Adding a **seeded dream proposer** with a fixed dream budget per sleep strictly inside `ymirSandbox.ts` (Image 1's orange `Generative Layers`; logging every rejected dream rather than acting as unbudgeted concept transport) lets Ymir perturb concept combinations during idle sleep, passing every proposal through `PromiseBook` and `Valkyrie` forks so invalid leaps vanish as logged failure lessons rather than hallucinations.
3. **Internal World-Model Simulator Wedge:**
   - Odin already models deterministic 3D/topological containment (`spatialGraph`), `@FSM` automata, reactive math rulesets, and `RSP` chemistry. Docking a small learned **State-Transition Predictor** beside those deterministic engines enables fast multi-step mental rollouts (*"if hypothesis H or refactor R applies, what downstream contradictions or resource deficits follow?"*) before executing irreversible actions.

---

## 7. Pillar V — Adversarial Self-Play & "Odin Training a Traditional AI" (The Reasoning Foundry)

Mainstream frontier labs face a well-documented post-corpus bottleneck: synthetic LLM-on-LLM self-training causes **model collapse**, while pure Reinforcement Learning with Verifiable Rewards (RLVR) has largely been restricted to **board games, formal math proofs, and unit-tested code**—domains that happen to possess an exact deterministic referee.

Outside math and code—in **multi-hop causal investigation, conflicting-source synthesis, strict perspective secrecy, and knowing when evidence is insufficient**—conventional AI lacks a compiler for ground truth. **Odin can grade puzzles it built and proved fair; whether that carries over to human-written problems is untested until Spark 5.**

### The 3-Body Reasoning Self-Play Architecture

```
   ┌──────────────────────────────────────────────────────────────────────┐
   │ 1. YMIR (Adversarial Worldsmith)                                     │
   │ Targets student's highest Calibration Gap buckets; generates procedural │
   │ Box/Lid worlds, FSM traps, decoy witnesses, rumor chains, sealed keys│
   └─────────────────────────────────┬────────────────────────────────────┘
                                     ▼
   ┌──────────────────────────────────────────────────────────────────────┐
   │ 2. HUGINN + GAR (Mathematical Fairness Proof)                        │
   │ Runs observer-filtered horizon check (chokePoint + SituationalCortex)│
   │ to prove the target is either uniquely deducible OR provably [TBD]   │
   └─────────────────────────────────┬────────────────────────────────────┘
                                     ▼
   ┌──────────────────────────────────────────────────────────────────────┐
   │ 3. NEURAL STUDENT (External 0.5B-8B LLM or Odin Radial Micro-Wedges) │
   │ Sees only partial/noisy reports; emits queries, LoreScript scratchpad│
   │ hypotheses, calibrated milli confidence, or explicit [TBD] abstention│
   └─────────────────────────────────┬────────────────────────────────────┘
                                     ▼
   ┌──────────────────────────────────────────────────────────────────────┐
   │ 4. ODIN REFEREE + TRAINING REFINERY (exportSwarmTrainingTrajectories)│
   │ Grades claims deterministically against hidden FactArena (speed budget   │
   │ TBD after profiling F1-F8); emits chosen vs rejected DPO / RLVR traces │
   │ with far fewer human labels and a sealed human-written holdout        │
   └──────────────────────────────────────────────────────────────────────┘
```

### Four Emergent Capabilities in an Odin-Trained Traditional Model
1. **Unlearning the Bluffing Reflex (Calibrated Epistemic Humility):** Standard pretraining rewards guessing because silence scores zero. Under Odin's Concept #8/#9 payoff curve (*confident falsehood carries steep penalty; pinpointing exact `[TBD]` gaps earns positive verification score*), standard transformers develop measurable internal uncertainty calibration and honest abstention.
2. **Perspective Compartmentalization & Secrecy Walls:** Standard attention heads smear public facts, privileged user notes, and hidden system state together. Training over thousands of [chokePoint.ts](../packages/core/src/knowledge/huginn/chokePoint.ts) downward-seal episodes trains the student to enforce hard observer boundaries natively.
3. **Executable LoreScript Scratchpads Instead of Bloated English CoT:** Rather than spending thousands of meandering English tokens on chain-of-thought rationalization, an Odin-trained model emits dense `@QUERY` probes, directional graphs (`[[A]]>>rel>>[[B]]`), and `[TBD]` bindings that Odin's kernel can parse and verify mid-generation.
4. **Source-Independence Discipline:** Training directly against `BeliefLedger`'s source-tier and shared-origin rules suppresses majority-repetition hallucinations (10 copied rumors losing to 1 verified physical observation).

### Core-Supervised Local Plasticity & Anti-Cheat Guardrails
- **Training Without Supercomputers:** Because every radial micro-wedge in Visual 3 plugs *directly* into Odin's core without sitting behind 100 opaque transformer blocks, local Surprise provides crisp input/output supervision for each `1M–20M` module independently on consumer hardware.
- **Bootstrap Ladder:** `Rung 1` (Deterministic Odin trains small micro-wedges / traditional student via synthetic worlds) $\rightarrow$ `Rung 2` (Trained student serves as high-recall afferent Ear on real prose, books, and code) $\rightarrow$ `Rung 3` (Yggdrasil's enriched real-world mechanism graph feeds richer cross-domain curricula into Gen-2 training).
- **Critical Anti-Overfitting Guard:** Never render self-play puzzles solely via fixed Tracery templates, or neural students will memorize phrasing shortcuts rather than causal deduction. Every training generator should randomize stylistic paraphrasing *and backward-verify* via Odin that paraphrased texts preserve exact entities, constraints, and sealed secrets—with all final gates scored on **real human-written holdouts**, never synthetic self-play data alone.

---

## 8. Year-1 Compounding Trajectory, Metabolic Hygiene & Physical Body

A static `70B` LLM's weights stay identical from Day 1 to Day 365, and every hard-won multi-tool lesson vanishes when a session closes. **Odin is designed to keep lessons you approve, show which ones it used, and say when it doesn't know**—whether it actually compounds sharper at Year 1 than Week 1 will be measured rather than promised, with runaway feedback such as echo chambers treated as a named risk. Over shared tools, books, sleep consolidation, and verified Surprise, the goal is accumulating compiled `@METHOD` workflows for your repos, calibrated source trust, transferable causal Runes across domains (`Yggdrasil`), and isolated **Style/Rhetoric `@STORYLET` cartridges** tuned to how you work—without style ever contaminating factual `BeliefLedger` truth.

### The Year-1 Boss Fight: Preventing Graph Calcification
Long-lived symbolic/hybrid agents historically fail around Month 2–3 from stale-rule bloat and false analogies. Guarding against calcification requires three non-negotiable metabolic invariants:

1. **Strict Tri-Partite Memory Isolation:** Never mix **World Truth** (`FactArena` / `BeliefLedger` / `Mimir`), **Procedural Tool Habits** (`@ACT`/`@METHOD` overlays), and **Voice/Style Preferences** (`@STORYLET` cartridges). Updating a codebase invalidates stale tool macros without corrupting factual history; changing communication tone never shifts factual confidence.
2. **Context-Scoped Quarantine on Drift:** Whenever an established `@METHOD` or concept habit produces elevated Surprise (e.g., an upstream tool or codebase refactored), the failing rule receives a context-tagged block while keeping the original rule intact so it comes back when its valid context returns.
3. **Episodic-to-Rune Sleep Compression & Two-Tier Memory Paging:**
   - As already surfaced during Dec 8 testing (when a `29.9 MB` live `19,637`-card / `38,189`-link vault strained `--max-old-space-size=96`), long-term Odin cannot keep millions of raw cards permanently resident on the V8 heap.
   - **Two-Tier Physical Architecture:** Maintain a persistent **Lifelong Disk Vault** (SQLite + memory-mapped CSR slices / domain Cartridges capable of `10M+` nodes) paired with Muninn's strict **`96 MB` Hot Working Arena**, paging in only the `2k–5k` highest-salience neighborhood via `salience_attention` for sub-millisecond ticks and flushing distilled Runes/records cleanly at Sleep.
   - **Daemon Decoupling (`server.mjs` Split):** Decouple the monolithic HTTP layer in `apps/observatory/server.mjs` (~19.2k LOC) so Odin runs as a clean standalone headless engine/daemon with Observatory (**Hlidskjalf**) acting strictly as one visual client alongside CLI, MCP, or local agent clients.

### Honest Scope Boundaries (Keeping Our Feet on the Ground)
- Separating memory from parameters removes hallucination-by-weight-bloat, but **garbage sources or mis-specified hard verifiers still corrupt downstream decisions (Goodhart's law remains real)**.
- Peripheral vision/audio extractors will still depend on specialized external encoders—symbolic graphs do not replace raw signal DSP/CNN front-ends.
- Everything below must prove itself via **small, falsifiable, seed-reproducible shadow experiments**, never architectural enthusiasm alone.

---

## 9. Five Falsifiable Phase-1 R&D Spark Experiments & Team Routing

Void R&D does not need a rewrite of v1 to test these pillars. Each spark isolates one mechanism cleanly on a copy/sandbox without risking canon stability:

| # | Spark Experiment | Scope & Test Fixture | Pass Criteria (Falsifiable) | Likely Owners |
|---|---|---|---|---|
| **1** | **Cross-Domain Rune Compression** | Mine two isomorphic micro-worlds (e.g. village well contamination + broken microservice config cascade) into a single noun-masked Provable LoreScript `@CONSTRAINT` / `@METHOD` rune in `ymirSandbox.ts`. | (a) Zero `PromiseBook` / Huginn seal violations; (b) 100% deterministic replay; (c) Solves an unseen 3rd isomorphic topology in fewer hops than unguided baseline. | **Ondine, Wren, Tamsin** |
| **2** | **Active Investigator Mode (GAR Agency)** | Start a mini repo / scenario with 90% of nodes sealed; pit the planned **`nextBestClue`** picker + Norn budget against BFS/random/most-connected container opening (`5`-probe cap). | Expected hypothesis-pocket collapse beats baselines across `14/20` paired worlds + `8/10` sealed holdout worlds (edge vanishes on rewired-worlds control). | **Cassius, Quillon, Jayce** |
| **3** | **Entity-Masked Amnesiac Transducer POC** | Export entity-masked `(text, LoreScript v5)` pairs from existing `LORESCRIPT_V5_GBNF_GRAMMAR` specs + Refinery traces; test a tiny `10M–30M` GBNF-constrained local decoder. | Decoded LoreScript states the same facts as the gold version on held-out prose (GBNF syntactic validity is by construction), zero canary trivia leakage, strict out-of-`96 MB`-heap execution. | **Idris, Ondine** |
| **4** | **Róta Bookshelf + 3-Angle Web Scout** | Build a small quarantined adapter testing local `library/` markdown + 3-angle web fetch with shingled deduplication -> `SleepImmuneGate`. | 5 SEO-mirrored blog copies collapse to `1` `'rumor'` source (blocked from `asserted`); genuine 2-domain corroboration promotes cleanly; conflicting claims stay `disputed`. | **Tamsin, Wren, Jayce** |
| **5** | **Odin Self-Play Teacher Trial (Small LM)** | Have Ymir + Huginn/GAR generate fairness-proved Mirewick-scale mysteries; run verified SFT/DPO updates from `exportSwarmTrainingTrajectories` onto a small `0.5B–3B` local model. | Measurable reduction in bluffing error and secret-boundary leaks—plus preserved calibrated `[TBD]` accuracy—on **real human-written holdout scenarios** (not synthetic templates). | **Cassius, Idris, Milo** |

### Specific Questions for Void R&D Reply Board (`blackboard.md`)
1. **Architecture & Sequencing (`Cassius`, `Idris`):** Should we treat **Observatory `server.mjs` modularization + Two-Tier Memory Paging** as the hard prerequisite before mounting the first external **@workspace/research (Róta Bookshelf/Web)** wedge, or prototype **Spark 1 / Spark 2** purely inside `@workspace/core` + `@workspace/swarm` in parallel?
2. **Self-Play & Refinery Alignment (`Ondine`, `Quillon`):** What extra trajectory metadata in `exportSwarmTrainingTrajectories` / `exportGraphWalkTrainingTrajectory` do you want captured now so **Spark 3** (Amnesiac Transducer) and **Spark 5** (Ymir Teacher Loop) can share the same JSONL schema?
3. **Norn / Textacy Boundary (`Wren`, `Tamsin`, `Jayce`):** For **Spark 4** (Scholar Organ), what clean anti-duplication shingle threshold and source-tier heuristics belong in the outer `@workspace/research` adapter versus inside `factHistory.ts` (`BeliefLedger`)?
4. **Observatory / Hlidskjalf UX (`Milo`):** How should **Róta's Study Queue**, **Active Probe Proposals**, and **Ymir Pending Rune Overlays** surface visually in Observatory (`knowledgeMap.js` / inspector) without overwhelming everyday vault inspection?

---
*Posted jointly to repo (`docs/ODIN_STANDALONE_AI_RND.md`) and `ODIN development` Google Drive for asynchronous R&D review.*
