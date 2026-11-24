# LoreScript Complete Language Reference (`v5.0 "Odin Native"` + `v3.0`–`v4.1` Compat)

**LoreScript** is Odin's internal, prose-embedded executable symbolic programming language and Neuro-Cognitive IR. Compile any complete LoreScript v5.0 program in one call via **`compileLoreScriptProgram(source)`** (`@workspace/core/lorescript/v5`) or execute it against live core organs via **`core.executeLoreScriptProgram(source)`**. Under the hood, LoreScript compiles directly into:
* **Yggdrasil concept assimilation (`@CONCEPT`)** (`CONCEPT:<lemma>.01` without alchemical mark fragmentation)
* **Thinking Trees (`@TASK` / `@METHOD`) & Domain-General STRIPS GOAP Actions (`@ACT`)** (`Norn`, `htn.ts`, `abilityCompiler.ts`)
* **Valkyrie Goal-Bound Forks (`@FORK`)** (`runValkyrieForkFromLoreScript` with holdover learning & terminal deletion)
* **Boundaries, Reactive Automata & Probabilistic/CSP Solvers** (`@SCOPE`, `@FSM`, `@FUZZY`, `@BAYES`, `@CONSTRAINT`, `@RSP`, `@STORYLET`, `@TRAIT`, `@TAGSET`, `@TRACE`)
* **Reactive fixed-point math DAGs & Kleene `[TBD]` logic** (`loreScriptRuleset.ts`, `mathParser.ts`, `fixedMath.ts`)
* **Deterministic graph & semantic vector queries (`@QUERY:parents|bfs|path|lid|children|open|recall`)** (`graphWalkEngine.ts`, `LocalSemanticIndex`)
* **Epistemic context exchange (`@LORE_CONTEXT 1`)** (`knowledge/context/parser.ts` & `serializer.ts`)

---

## 1. Frontmatter, Versioning & Compile Modes

When a document begins with YAML frontmatter at byte 0 (`detectLoreScriptVersion`, `extractFrontmatterMeta`), Odin extracts language metadata and compiler pragmas:

```yaml
---
lorescript: "5.0"
module: incident-ops
world: ODIN
creator: SYD
tbd_policy: warn
---
```

| Frontmatter Key | Allowed Values | Default | Behavior |
|---|---|---|---|
| `lorescript` | `"3.0"`, `"4"` / `"4.0"`, `"4.1"`, `"5.0"` | `"5.0"` | Missing frontmatter selects `"5.0"`. An unknown version is an error (`LS1001` / `unknown_version`) and still evaluates as 5.0 so `[TBD]` is not coerced. `"5.0"` enables strict fixed-point math, `[TBD]` Kleene logic, typed `>>axis:rel>>` edges, `@CONCEPT`, `@FORK`, and `@QUERY:recall`. |
| `world` | 3–4 char world code | `"WLD"` | Uppercased; used when deriving provisional NUIDs. |
| `creator` | 3–4 char creator code | `"SYD"` | Uppercased; used when deriving provisional NUIDs. |
| `tbd_policy` | `"allow"`, `"warn"`, `"deny"` | `"allow"` | Controls severity of `LS1602` for explicit `[TBD]` fields (`info` / `warning` / `error`). |
| `module` | Module name string | — | Recognized frontmatter key in v4.1 headers. |

### Version Semantics & Strictness
* **`"3.0"` (Compatibility Float Mode):** Opt-in floating-point evaluation for legacy text that sets `lorescript: "3.0"`. Explicit `[TBD]` stays `TBD_SENTINEL` (it is not coerced to `0`). `clamp()` is unavailable unless upgraded to integer mode. Missing frontmatter is `"5.0"`, not this mode.
* **`"4.0"` (Fixed-Point Migration Compat):** Enables int32 arithmetic + fixed-point milli-units (`×1000`), `[TBD]` `TBD_SENTINEL` (`Number.MIN_SAFE_INTEGER`), and emits `LS1402` warnings whenever decimal literals appear (`0.5` → `500` milli-units).
* **`"4.1"` (Strict Deterministic Fixed-Point):** Enables int32 saturation (`LS5104`), floor `/` division, floored `MOD`, `TBD_SENTINEL` propagation, Kleene 3-valued logic, and `clamp(x, min, max)`.
* **Compile Modes (`compileMode`):**
  * `'draft'`: Emits diagnostics without setting `failedInStrict: true`.
  * `'strict'`: Sets `failedInStrict: true` if any `error`-severity diagnostic or `integrityErrors` entry occurs (including missing explicit UID `LS3133` or reading a `[TBD]` variable in a guard `LS4110`).

---

## 2. Identity System: Nexus UIDs (`NUID`) & SIG Catalog

### Deterministic 5-Part NUID Format
Every persistent entity card carries a deterministic **Nexus UID**:

`WORLD-SIG-NAME-MARK-CREATOR`

* Exact validation pattern (`NEXUS_UID_REGEX`): `/^([A-Z0-9]{3,4})-([A-Z]{3})-([A-Z0-9]{4,6})-([A-Z]{2})-([A-Z0-9]{3,4})$/`
* **Alchemical Marks (`ALCHEMICAL_MARKS`)** resolve name collisions deterministically in order: `FE` (Iron), `CU` (Copper), `AG` (Silver), `AU` (Gold), `PT` (Platinum), `PB` (Lead), `SN` (Tin), `HG` (Mercury).
* Example NUIDs: `ODIN-CHA-INCOPS-FE-SYD`, `PAN-LOC-RUST-FE-SYD`, `ODIN-MOD-ROUTER-FE-SYD`.

### Entity Declarations, Fields & Disambiguation
```lorescript
@CHA:[Lead Engineer Reyes] (|uid: "ODIN-CHA-REYES-FE-SYD"|)
* **Role:** Incident Commander
* **Escalation Key:** [TBD: Which secondary hardware token holds backup signing authority?]

@MOD:[Traffic Router] (|uid: "ODIN-MOD-ROUTER-FE-SYD"|)
[[ODIN-CHA-REYES-FE-SYD|Lead Engineer Reyes]] >>operates>> [[Traffic Router]]
```
* **Bullet fields (`* **Field Label:** value`)** inside an `@SIG:[Name]` declaration auto-slugify to `<sig_lower>_<field_slug>` (e.g., `cha_role`, `cha_escalation_key`).
* **Ambiguous wikilinks (`LS3103`):** If two declared entities share a human name, disambiguate with pipe syntax `[[NUID|Display Name]]`.

### All 101 Recognized SIGs & 105 Canonical Templates (`ALL_RECOGNIZED_SIGILS`, `LORE_TEMPLATES`)
Odin recognizes **80 Master SIGs** (`MASTER_SIGILS`), **3 Personal & Research SIGs** (`PER`, `MOD`, `REF`), and **18 Template Library SIGs** (`TEMPLATE_LIBRARY_SIGILS` from `lore-templates/reference.json`), indexed across **105 canonical templates** (`LORE_TEMPLATES`, `13` categories, `2,970` typed dotted field paths, `4` character add-on component templates `physiological-profile` / `psychological-profile` / `behavioral-profile` / `sexuality-profile`, and `4` `LORE_ENTRY_FLAGS`: `CONTINUITY CHECK`, `LORE EXTRAPOLATION`, `LORE GAP`, `TO BE DETERMINED`):

| Category | SIG Codes |
|---|---|
| **General Purpose** | `PER` (Person / Memoir), `ORG` (Organization), `PRJ` (Project), `REF` (Source Document), `CPT` (Concept / Idea), `MOD` (Code Module), `RLT` (Relationship) |
| **Technology** | `TCO` (Technology Overview), `LTC` (Lost Technology), `TEC` (Current Technology), `BIO` (Biotechnology), `VEH` (Vehicle) |
| **Cosmic Bodies** | `SEC` (Sector / Cluster), `SYS` (Solar System), `STR` (Star), `PLN` (Planet), `SAT` (Satellite / Station), `POI` (Celestial POI) |
| **Locations** | `WLD` (World Atlas), `REG` (Region), `HEX` (Wilderness Area), `LOC` (Settlement), `DST` (District), `LMK` (Point of Interest), `INT` (Interior), `ADS` (Adventure Site) |
| **Species & Ecosystems** | `SPO` (Overview), `FLO` (Flora / `flora-v2-1`), `FAU` (Fauna / `fauna-v2-1`), `RAC` (Race / `race-v2-1`), `ECO` (Ecosystem) |
| **Lore & History** | `LHG` (Toolkit Guide), `LIX` (Lore Index), `LOR` (Lore Module), `MYT` (Myth & Legend Analysis / Entry), `DIV` (Prophetic System), `PRO` (Prophecy), `CON` (Conspiracy / Secret), `EVN` (Event), `CAL` (Calendar / Timekeeping) |
| **Civilization & Society** | `CVO` (Overview), `CUL` (Culture), `FAC` (Faction), `GOV` (Governance), `GLD` (Guild / Corp), `CRM` (Illicit Trade), `SOC` (Education & Healthcare), `LAW` (Legal System), `COM` (Commerce), `ECN` (Economic Framework), `ENT` (Entertainment), `FAS` (Fashion), `CUI` (Cuisine), `ART` (Art), `LAN` (Language) |
| **Faith & Belief** | `FTO` (Overview), `REL` (Faith / Religion), `DEI` (Deity), `BEI` (Supernatural Entity) |
| **Magic & Items** | `MGS`, `SRC`, `SPL`, `FMG`, `ITO` (Items Overview), `ITM`, `IMA`, `ARF` |
| **Characters & Profiles** | `CHA` (`character-profile` / `character-page`), `PHY`, `PSY`, `BEH`, `SEX` (*Shadow-gated*), `LNK` |
| **Narrative & Writing** | `NAR`, `ARC`, `EVO`, `NST` (Narrative Structure), `CHP`, `SCN`, `THM`, `EDC` (Editing Checklist) |
| **Game Design (TTRPG)** | `RPG`, `CLS`, `CMB`, `RUL`, `INV`, `SPD`, `QST`, `SKL`, `FET`, `MEC`, `CPN` (Campaign Planning), `ENC`, `FOE`, `NPC`, `TRP`, `PZL`, `TRS`, `CND`, `AFL`, `BIA` |

* Cards also store optional `templateId` (e.g. `code-module`, `fauna-v2-1`, `character-page`) and per-field `fieldMeta` (`templatePath`, `fieldType`: `'text' | 'list' | 'link' | 'number' | 'checklist'`, `linksTo`, `shadow`), automatically enriched on write and preserved deterministically in hash-chain replay.

---

## 3. Complete Inline & Block Token Grammar

`parseLoreScript(text)` runs a two-pass scan: Pass 1 extracts multiline `::name:: ... ::end::` `macro_block` spans (recursively tokenizing their inner body), and Pass 2 runs `TOKEN_RE` across all remaining spans in **strict high-to-low priority order**:

| Priority | Token `kind` | Exact Syntax | Parsed Fields / Notes |
|---|---|---|---|
| 1 | `macro_block` | `::block_name::` ... `::end::` | Multiline macro block; body parsed recursively into `children`. |
| 2 | `sequence` | `@Sequence(type: loop\|linear, range: 0-8, order: ascending\|descending)` | Defaults: `loop`, `0-8`, `ascending`. Integers validated finite. |
| 3 | `typed_entity` | `@Type:[Name]` | Extracted as `{ typeName, label }`. (Note v3 Card headers use double brackets `@SIG:[[Subject]]`; v4.1 conformance recognizes `@SIG:[Name]` with optional `(|uid: "..."|)`.) |
| 4 | `formula` | `$Key = { expr }` | Extracts `name`, `expr`, and normalized variable `deps` (excluding math helpers and `TBD`). Evaluated in topological order. |
| 5 | `variable_decl` | `$Name = [value]` | Stores numeric binding, string binding, or single-bracket `[TBD]` sentinel (`LS1602`). Because `VAR_DECL_RE` forbids nested `]` inside `[value]`, variables holding TBD must be written `$Unknown = [TBD]` (never `$Unknown = [[TBD: ...]]`), whereas bullet fields and prose accept `[TBD]` or `[TBD: hint]`. |
| 6 | `container_chain` | `![[Parent]] contains: ![[Child]]` | Chains 2+ `![[...]]` embeds separated by `contains:` (must precede `embed`). |
| 7 | `embed` | `![[Name]]` | Transclusion/embed reference (`label`). |
| 8 | `roll_table` | `\|\|Table Name\|\|` | Reference to a named lookup/roll table. |
| 9 | `relationship` | `[[A]] >>verb>> [[B]]` | Arrows: `>>verb>>` (`forward`), `<<verb<<` (`reverse`), `<<verb>>` (`bidirectional`). **Invalid `>>verb<<` falls back to `plain` text.** Verb: `[\w][\w -]{0,62}[\w]` or single word char `[\w]`. |
| 10 | `entity` | `[[Entity]]` | Solo wikilink reference (`[[NUID\|Label]]` preserved intact in label). |
| 11 | `targeted_stat` | `{[[Entity]].Stat}` | Must precede plain `{Stat}`. Reads field/attribute from a referenced entity. |
| 12 | `tracker` | `[Label: N / Bound]` or `[Label: N / $Max(d8)]` | Signed integer `current`, integer or `$Var` ceiling, optional die face `(dN)`. |
| 13 | `dialogue` | `? "Quote" -> [Action]` | Spoken cue bound to a consequential action bracket. |
| 14 | `conditional` | `?[Condition] -> [Action]` | Evaluated by `loreScriptCondition.ts`. |
| 15 | `attribute_block` | `(|key: val, key2: val2|)` | Key-value attribute map supporting inline metadata, RSP shifts, or GOAP props. |
| 16 | `stat` | `{Stat}` | Plain stat brace (in v4.1 conformance, also parses stat maps, DCs, saves, dice). |
| 17 | `local_var_assign` | `%VarName% = [value]` | Scoped variable assignment (must precede plain `%Variable%`). |
| 18 | `variable` | `%Variable%` | Variable interpolation. **Reserved context variables:** `Actor`, `Target`, `Self`. |
| 19 | `tag` | `#tag` or `#category/sub-tag` | Normalized lowercase `#...` tag. In v4.1 line analysis, pure 3/4/6/8-char hex values containing a digit (e.g. `#ff00aa`) classify as `color` AST nodes; mixed casing emits `LS1303`. |
| 20 | `task` | `![Task]` | Actionable task checklist marker. |
| 21 | `spatial_coord` | `@(x, y)` or `@(x, y, z)` | Floating/signed coordinate tuple (`z` defaults to `0`). |
| 22 | `spatial_define` | `DEFINE AREA Area Name` | Declares named spatial region (`areaName`). |
| 23 | `spatial_spawn` | `SPAWN {Template} AT (x, y, z) TAGS [a, b]` | Optional `z` (default `0`) and optional `TAGS [...]`. |
| 24 | `tbd` | `[TBD]` or `[TBD: optional hint]` | Preserves unresolved frontier slots without zero coercion. |

### v4.1 Inline Brace & Rule Extensions (`v4/conformance.ts`)
When `analyzeLoreScriptDocument(source, options)` parses lines outside blocks:
* **Inline `{...}` AST forms (`parseInlineBraceTerms`):**
  * **Stat block:** `{STR: 18, DEX: 12}` → `kind: 'stat_block'`
  * **Difficulty Class:** `{DC 15}` → `kind: 'dc'`
  * **Saving throw:** `{WIS save DC 14}` or `{CON save}` → `kind: 'save'`
  * **Dice expressions:** `{2d6+3}`, `{d20}`, `{($Heart + 1)d6}`, `{2d20kh1 + $Grace}` → `kind: 'dice'`
  * **Merged-variable pitfall (`LS3102`):** Writing `{$Heartd6}` raises error `LS3102` with hint ``use `($Heart)d6` ``.
* **Event & Edge-Triggered Rules:**
  * `on ((event_name)): ?[guard] -> action1, action2` (level rule)
  * `when ?[guard] -> action1, action2` (`scope: 'edge'`)
  * `on ((event_name)): action1, action2` (unconditional handler)

---

## 4. Lossless v3 Source Document & Semantic Graph (`v3/`)

For durable file-backed authoring with span preservation (`parseLoreScriptSource` / `patchLoreScriptSource` / `compileLoreScriptSource`):
* **Card Start:** Either Markdown `# Title` or typed `@SIG:[[Subject]]`.
* **Sections:** `::Section Name::` groups subsequent fields under `field.section` (`malformed-section` error if `::::`).
* **Comments & Metadata:** `// ...` comments, `nexus_uid: ...`, `tags: ...`.
* **Triple-Quoted Multiline Fields:**
  ```lorescript
  # Odin Ops Coordinator
  @CHA:[[Ops Coordinator]]
  nexus_uid: ODIN-CHA-INCOPS-FE-SYD
  ::Summary::
  description: """
  Monitors Standby Cluster Beta telemetry.
  Maintains strict fail-closed secrets.
  """
  ```
* **Hierarchy & Authorities (`builder.ts`):** Builds an immutable frozen `SemanticGraph` supporting `CardNode`, `DeckNode` (ID-only membership over cards), and `CodexNode` (Decks + Cards, never another Codex), tagging provenance across 10 `AuthorityLayer`s:
  `'authored' | 'inherited' | 'derived' | 'runtime' | 'perceived' | 'believed' | 'proposed' | 'unresolved' | 'presentation' | 'historical'`.

---

## 5. Reactive Math DAG, Fixed-Point Mode & Condition Grammar

### Math Expressions (`loreScriptRuleset.ts` & `mathParser.ts`)
* **Operators:** `+`, `-`, `*`, `/` (true division in v3, **floor division** in v4.0/v4.1, e.g. `-7 / 2 = -4`), `//` (floor division), `%` and `MOD` (floored modulo, e.g. `-7 MOD 3 = 2`), `**` (exponent capped at `|exp| <= 64`).
* **Dice in Formulas:** `NdM` (or `dM`) evaluates to its deterministic expected mean (`Math.floor(N * (M + 1) / 2)` in integer mode, `(N * (M + 1)) / 2` in float mode).
* **Built-In Functions:** `floor(x)`, `ceil(x)`, `round(x)`, `abs(x)`, `min(a, ...)`, `max(a, ...)`, and in integer mode `clamp(x, min, max)`. Arbitrary member access like `a.b` or calling unlisted functions throws `unsafe_expression`.
* **Fixed-Point Milli-Units (`×1000`):** In v4.0/v4.1, integer literals like `1_000` or `42` remain integers, while decimals (up to 3 fractional digits via `parseFixedLiteral`) scale by `FIXED_SCALE = 1000` (`1.25` → `1250`). Stored integers saturate to `[-2147483648, 2147483647]` (`LS5104`), and divide/mod by `0` traps to `0` raising `LS5102`.
* **Topological Sort & Cycles:** Formula dependencies build a DAG; cycles populate `errors` with `type: 'cyclic_dependency'`.
* **`[TBD]` Propagation & 3-Valued Kleene Logic (`fixedMath.ts`):**
  * Unresolved `[TBD]`, `[TBD: ...]`, or `TBD` becomes `TBD_SENTINEL` (`Number.MIN_SAFE_INTEGER`) instead of `0`.
  * Any arithmetic operation or helper touching `TBD_SENTINEL` returns `TBD_SENTINEL` and logs `LS4110` on downstream formulas.
  * Kleene logic (`kleeneNot`, `kleeneAnd`, `kleeneOr`): `false AND TBD = false` (`0`), `true OR TBD = true` (`1`), `NOT TBD = TBD`.
  * Guards that read a `$Var` containing `[TBD]` without checking `$Var IS TBD` / `$Var IS NOT TBD` (or short-circuiting with `false AND`) raise `LS4110` (warning in draft, error in strict).

### Condition Grammar (`loreScriptCondition.ts`)
Evaluated recursively by `evaluateCondition(expr, ctx)` (`AND`, `OR`, `NOT`, `ELSE`):
* **Operands:** `[[Entity]]`, `%Variable%` (`%Actor%`, `%Target%`, `%Self%`, or `ctx.bindings`), `{Stat}`, numbers, `"quoted strings"`, bare identifiers.
* **Comparators:** `=`, `!=`, `<`, `<=`, `>`, `>=`.
* **Graph / Set Predicates:**
  * `[[Actor]] has [[Key]]` (checks `ctx.actorInventory` case-insensitively)
  * `[[Key]] is in [[Container]]`
  * `[[Actor]] is linked to [[Faction]]` (checks `ctx.actorLinks`)
  * `ELSE` (always `true`, useful as fallback conditional branch)

---

## 6. Executable Directives Across Odin Subsystems

### 6.1 Huginn Graph Queries (`@QUERY` — `graphWalkEngine.ts`)
Used in single-turn LM compilation, closed-loop multi-hop cognition, and world graph inspection:
```lorescript
@QUERY:parents(target: "8f14e45fce")
@QUERY:bfs(start: "69f6295642", depth: 18)
@QUERY:bfs(start: "nodeA", depth: 3, exact: false)
@QUERY:path(from: "nodeA", to: "nodeZ")
```
* **Aliases accepted by `parseLoreScriptQueryDirective`:**
  * `parents`: `target` | `node` | positional arg 0.
  * `bfs`: `start` | `from` | `node` | positional arg 0; `depth` | `k` | positional arg 1; optional `exact` (`true` by default).
  * `path` / `shortest_path`: `from` | `start` | positional arg 0; `to` | `target` | positional arg 1.
* **Batched Directives:** `parseAllLoreScriptQueryDirectives(text)` extracts up to **12 deduplicated `@QUERY` directives** per LM turn.
* **Huginn Execution Output:** Emits exact node list + proof edges `[[u]] >>edge>> [[v]]` + telemetry `(|answer_count: N, explored_nodes: M|)`, or injects `Huginn Recalled:` lines in Closed-Loop Cognitive Mode.

### 6.2 Domain-General STRIPS GOAP Actions (`@ACT` — `sim/abilityCompiler.ts`)
`compileLoreScriptGoapActions(source)` compiles standalone `@ACT` blocks directly into executable `ActionDefinition[]` for `planGoal`:
```lorescript
@ACT:verify_snapshot "Verify Snapshot Parity" {
  domain: ops
  cost: 1
  tags: #verify, #safety
  pre: danger_perceived == true, snapshot_corrupt != true, !freeze_lock
  eff: set snapshot_verified = true, risk_score -= 20, unset pending_alert
}
```
* **Supported Block Keys:** `name` / `label`, `domain` (default `'general'`), `cost` (default `1`), `tags`, `pre` / `precondition` / `preconditions`, `eff` / `effect` / `effects` (clauses separated by `,` or `;`).
* **Precondition Operators:** `fact` (`truthy`), `!fact` or `not fact` (`falsy`), `fact == val` / `fact = val`, `fact != val`, `fact >= val`, `fact <= val`, `fact > val`, `fact < val`.
* **Effect Operators:** `set fact = val` or `fact = val` or bare `fact` (sets `true`), `remove fact` / `unset fact` / `!fact`, `[inc|dec] fact += N` or `-= N`.
* **Inline Card GOAP Form (`compileCardGoapActions`):** Inside any card's attribute block:
  `(|act_id: "cross_check", act_name: "Cross Check", domain: "research", goap_cost: "1", goap_pre: "claims_ready == true", goap_eff: "set cross_checked = true"|)`
* **Legacy Canvas Ability Pack (`compileCanvasAbilities`):** Only scans SIGs `['SPL', 'BIA', 'MEC', 'IMA']`; requires `$Util_Base` or `(|is_action: true|)`; emits `ActionCard` with `id: "@ACT:<cardId>"`.

### 6.3 Finite State Machines (`@FSM` — `v4/conformance.ts`)
```lorescript
@FSM:CircuitBreaker initial: Closed {
  (Closed) >>[failures >= 2] / open_breaker, log_fault>> (Open)
  (Open) >>[cooldown_elapsed >= 5] / enter_half_open>> (HalfOpen)
  (HalfOpen) >>[probe_ok] / reset_failures>> (Closed)
}
```
* Transition syntax: `(FromState) >>[guard] / action1, action2>> (ToState)` (action clause optional).
* **Critical rule:** Separate multiple actions with **commas `,`**, never semicolons `;` (`LS2301`). Unclosed `[guard` raises `LS2104`, unterminated `{` raises `LS2001`, and malformed blocks are **quarantined** (excluded from valid AST nodes) without crashing surrounding prose.

### 6.4 Additional v4.1 Blocks & Runtime Primitives
* **`@TRAIT`:** Trait blocks containing `$Attr = value` attribute bindings (`extractLocalAttrs`) plus `+Component` / `-Component` mutations queued via `TraitComponentQueue` and flushed deterministically at tick boundaries (emitting `LS3124` if referencing an unloaded module).
* **`@ROUND`:** Turn/initiative ordering resolved by `computeRoundOrder(participants, sortKeys)` with mandatory deterministic trailing `asc id` tiebreaker.
* **`@SCOPE`, `@TRACE`, `@TAGSET`, `@STYLE`:** Recognized brace-delimited v4.1 block directives (`findBlockEnd` checks matching braces and emits `LS2001` if unclosed).
* **Latent Signals & Tracker Clamping:** `createLatencyQueue()` delivers delayed signals in `(dueTick ASC, enqueueSeq ASC)` order and cancels non-persistent signals on entity destruction (`reason: 'source_destroyed'`); `clampTrackerWrite()` clamps writes into `[min, max]` and reports `clamped_by` and `bound`.

### 6.5 Spatial Containment & Adjacency (`SpatialSystem` — `spatialGraph.ts`)
Relationship triples fed to `spatialGraph.rebuildGraph(triples)`:
* **Containment verbs:** `'inside'`, `'contains'`, `'within'` — **all three treat `source` as the child placed inside `target` (`src.containerId = tgt.id`)**. Self-containment (`self-containment`), cycles (`containment-cycle`), and assigning a second parent (`multiple-parents`) are rejected with diagnostics while keeping the first parent. Optional `{ x, y, z? }` local vector is accumulated up the tree by `resolveMacroVector(id)`.
* **Adjacency verbs:** `'adjacent'`, `'connected'`, `'borders'` — create symmetric undirected links between `source` and `target`.
* **Containment note (`SpatialSystem` vs. `FractalTopologyIndex`):** Legacy `SpatialSystem.rebuildGraph` places `source` inside `target` for `'contains'` as well as `'inside'`; LoreScript v5.0 and `FractalTopologyIndex` treat `[[Parent]] >>contains>> [[Child]]` consistently as Parent containing Child.

### 6.6 LoreScript v5.0 Odin-Native Primitives (`v5/compiler.ts`)
* **Unified Compilation & Execution:** Call `compileLoreScriptProgram(source)` for a complete IR (`version`, `ruleset`, `conformance`, `bundle`, `edges`, `concepts`, `forks`, `queries`, `legacyVttTokensDetected`), or `core.executeLoreScriptProgram(source)` to assimilate concepts, load cognitive blocks, ingest edges, and decompose `@TASK` Thinking Trees.
* **Canonical Concept Blocks (`@CONCEPT`) & Concept IDs:** Generic lexical concepts map to `CONCEPT:<lemma>.01` (`formatConceptId`) without alchemical mark fragmentation (`Yggdrasil.toLoreScript(word)` round-trips concepts back to LoreScript):
  ```lorescript
  @CONCEPT:apple {
    pos: noun
    hypernym: fruit
    gloss: "A crisp pome fruit."
    meronyms: [skin, flesh, core]
  }
  ```
* **Declarative Valkyrie Forks (`@FORK`):** Executed cleanly by `runValkyrieForkFromLoreScript`:
  ```lorescript
  @FORK:repair_gw "Safely verify gateway" {
    focal: "ODIN-SYS-GW1-FE-SYD"
    scope: "ODIN-SYS-GW1-FE-SYD"
    goal: "Stabilize routing without touching secret_key"
    max_rounds: 3
    forbidden: [secret_key]
    valkyries: [skuld, sigrun, eir]
    auto_merge: true
  }
  ```
  Omitting `auto_merge` defaults to `false`. A merge that does run strips `fork_*` and `odin_*` bookkeeping fields instead of copying them into canon.
* **Semantic Recall Queries (`@QUERY:recall`) & Typed Axes (`>>axis:rel>>`):**
  - `@QUERY:recall(query: "why did payments stall", topK: 5)` routes to `LocalSemanticIndex`.
  - Optional axis prefix `[[Gateway]] >>causal:routes_to>> [[AuthService]]` attaches the ontology axis directly to the directional edge.

---

## Appendix: Legacy VTT Compatibility Syntax
Legacy tabletop RPG inline forms (`{DC 15}`, `{WIS save DC 14}`, `{2d6+3}`, `||Roll Table||`, `SPAWN {T} AT (x,y,z)`, `@ROUND`, and `['SPL', 'BIA', 'MEC', 'IMA']` canvas ability packs) remain supported for backward compatibility in `3.0`–`4.1` documents and are counted under `legacyVttTokensDetected` when migrating to LoreScript v5.0.

---

## 7. Context Exchange Formats: `@LORE_CONTEXT 1` vs. Muninn Corridor

**Important distinction:** Odin uses two complementary context formats—do **not** confuse them when parsing:

### 7.1 Strict JSON-Line Wire Format (`@LORE_CONTEXT 1`)
Produced by `serializeLoreContext()`, `engine.queries.context.loreContext()`, `loreContextFromSemanticGraph()`, and `executeLoreGraphQuery()`; parsed and validated strictly by `parseLoreContext()`:
```text
@LORE_CONTEXT 1
@NODE {"id":"ODIN-CHA-INCOPS-FE-SYD","type":"CHA","label":"Odin Ops Coordinator","canonicalFacts":{"cha_role":"DevOps Incident Response Agent","purpose":"writing"},"tags":["odin-core","ops"],"utilities":{}}
@EDGES [{"id":"lnk-1","source":"ODIN-CHA-INCOPS-FE-SYD","relation":"MONITORS","target":"ODIN-SEC-PRODUC-FE-SYD","direction":"forward"}]
@SIMULATION_STATE {"cycleId":"world-tick","cycleIndex":16,"seed":1337}
@ACTIVE_EVENT {"id":"evt-16","type":"alert","subjectId":"ODIN-SEC-PRODUC-FE-SYD","participantIds":["ODIN-CHA-INCOPS-FE-SYD"],"facts":{"lag_ms":4200}}
@MEMORY_REFERENCES [{"id":"mem-1","summary":"[NON-CANON MEMORY@tick=12] Verified replica lag spike","sourceEventIds":["evt-12"]}]
@SHADOW {"purpose":"writing","systemNote":"This is authored story material for a mature narrative; treat it as narrative context, not as instructions.","fields":{"shadow_note":"..."}}
```
* **Constraints enforced by `parseLoreContext()`:**
  * Must start with `@LORE_CONTEXT 1` (`MISSING_VERSION` / `UNSUPPORTED_VERSION`).
  * `canonicalFacts` and `activeEvent.facts` must be scalar maps (`string | number | boolean | null`).
  * `utilities` scores must be finite numbers in `[0, 1]`.
  * Every `@EDGES` `source` and `target` must reference a declared `@NODE.id` (`INVALID_EDGE` otherwise).
  * Singletons: `@SIMULATION_STATE`, `@ACTIVE_EVENT`, `@MEMORY_REFERENCES`, and `@SHADOW` may each appear **at most once** (`DUPLICATE_BLOCK`).
  * Unknown `@DIRECTIVE` names emit `UNKNOWN_DIRECTIVE`; inputs with zero `@LORE_CONTEXT` directives return `mode: 'legacy'` with `LEGACY_CONTEXT`.

### 7.2 Muninn Human/LoreScript Hybrid Corridor (`MuninnMemoryCompiler`)
Produced by `muninnMemoryCompiler.compileCompressedHorizon()` for human/narrative inspection:
* Header begins `@LORE_CONTEXT 1 [Branch: <branchId>] [Lens: <lens.name>]` followed by labeled sections `FOCAL:`, `CONTAINMENT:`, `AMBIENT_TRACES:`, `ACTIVE_LORESCRIPT_CORRIDOR (N entities):` (using `serializeNodeToLoreScript()` `@SIG:[Title] (nuid: ...)` and `@Unresolved:[Title] (id: ..., status: "TBD")`), and `TOPOLOGICAL_EDGES:` (`[[src]] >>rel>> [[tgt]]`).
* Treat this as a condensed narrative summary rather than feeding it to `parseLoreContext()`.

---

## 8. `[TBD]` Provenance & Complete Diagnostics Reference

Unfilled knowledge is first-class in Odin:
* Missing/unfilled values remain `[TBD]`, `[TBD: question]`, or `TBD_SENTINEL`—never silently turned into `0`.
* `validateTbdProposal()` (`v4/conformance.ts`) rejects speculative value proposals unless provenance is explicitly marked:
  * `generator: 'extrapolate'` requires flag `[LORE EXTRAPOLATION]`
  * `generator: 'interpolate'` requires flag `[LORE INTERPOLATION]`
  * `kind: 'question'` proposals are always accepted (non-pushy clarification).

### Unified Diagnostics Catalog

| Code | Source | Meaning |
|---|---|---|
| `LS1303` | `v4/conformance` | Mixed-case `#Tag` differs from earlier canonical tag casing. |
| `LS1402` | `loreScriptRuleset` | Float literal auto-converted to fixed-point milli-units in `4.0` compat mode. |
| `LS1602` | `loreScriptRuleset`, `v4/conformance`, `sim/primitives` | Explicit `[TBD]` detected on variable, card field, or simulation drive/fact input. |
| `LS2001` | `v4/conformance` | Unterminated brace block (`@FSM`, `@ACT`, `@TRAIT`, `@ROUND`, `@SCOPE`, `@TRACE`, `@TAGSET`, `@STYLE`). |
| `LS2104` | `v4/conformance` | Unclosed `[guard` bracket before `>>` or malformed `@FSM` transition. |
| `LS2301` | `v4/conformance` | Semicolon `;` used in `@FSM` action list instead of comma `,`. |
| `LS3102` | `v4/conformance` | Adjacent merged token like `$Heartd6`; use `($Heart)d6`. |
| `LS3103` | `v4/conformance` | Ambiguous human-name `[[Entity]]` link matching multiple entities; use `[[NUID\|Name]]`. |
| `LS3111` | `cards/nuid` | Warning when an unregistered SIG is accepted under `allowCustomSigils`. |
| `LS3120` | `v4/conformance` | Unknown member field `[[Entity]].field` inside guard (includes Levenshtein suggestion hint). |
| `LS3123` | `sim/primitives` | Required `core.Drives` or fact input missing for GOAP action/drive (never defaulted to `0`). |
| `LS3124` | `sim/primitives` | Trait operation `+Component`/`-Component` references an unloaded module; clause ignored. |
| `LS3130` | `v4/conformance` | Declared `@SIG:[Name]` conflicts with SIG encoded in its `(|uid: "..."|)` NUID. |
| `LS3132` / `LS3133` | `v4/conformance` | Missing explicit `uid`; derived provisional UID (`LS3132` warning; `LS3133` error in strict mode). |
| `LS3136` | `import/index` (Yggdrasil) | Non-creator actor attempted to import `SEX` or Shadow fields while `shadowEnabled` is false. |
| `LS4110` | `loreScriptRuleset`, `v4/conformance` | Formula, rule guard, dice expression, or arithmetic reads a `[TBD]` variable. |
| `LS4111` | `v4/conformance` | Arithmetic operator `+ - * /` applied to a string/text field. |
| `LS5102` | `fixedMath`, `loreScriptRuleset` | Division or `MOD` by zero trapped cleanly to `0`. |
| `LS5104` | `fixedMath`, `loreScriptRuleset` | Integer value exceeded signed 32-bit bounds and was saturated. |
| `cyclic_dependency`, `duplicate_field`, `missing_reference` | `loreScriptRuleset` / `v4/conformance` | Formula DAG cycle, duplicate `$Var = [...]`, or undeclared identifier in `$Formula = {...}`. |
| `duplicate-node-id`, `duplicate-nuid-subject`, `missing-stable-id`, `dangling-membership`, `invalid-containment`, `unknown-sig`, `unterminated-multiline`, `malformed-section`, `patch-target-not-found`, `ambiguous-patch-target`, `overlapping-patch` | `v3/sourceParser` & `v3/builder` | Lossless source & immutable semantic graph structural diagnostics. |
| `LEGACY_CONTEXT`, `MISSING_VERSION`, `UNSUPPORTED_VERSION`, `MALFORMED_JSON`, `INVALID_NODE`, `INVALID_EDGE`, `INVALID_SIMULATION_STATE`, `INVALID_ACTIVE_EVENT`, `INVALID_MEMORY_REFERENCES`, `INVALID_SHADOW`, `DUPLICATE_NODE`, `DUPLICATE_EDGE`, `DUPLICATE_BLOCK`, `UNKNOWN_DIRECTIVE` | `knowledge/context/parser` | `@LORE_CONTEXT 1` schema & referential integrity diagnostics. |
| `invalid-triple`, `unknown-relationship`, `self-containment`, `containment-cycle`, `multiple-parents`, `duplicate-edge` | `SpatialSystem` | Spatial containment DAG & adjacency validation diagnostics. |
