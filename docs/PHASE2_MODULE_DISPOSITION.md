# Phase 2 Dormant / Test-Only Module Disposition (Task 2.5)

Explicit **wire vs. defer** disposition for symbols audited at the close of Phase 2.

| Symbol | Location | Previous Status | Disposition | Details & Verification |
| --- | --- | --- | --- | --- |
| `stepRspMedium` | `packages/core/src/sim/rsp/rspKineticsEngine.ts` | Test / `massAudit.ts` only | **WIRED** | Mounted live inside Observatory `POST /api/huginn/infuse` (`apps/observatory/server/routes/sleepAndCognitionRoutes.mjs`) with chemistry enabled, updating `rt.state.rspMediumState`, `rt.state.heartbeat.lastRspStressMilli`, and `flashpointTriggered`. Verified in `scripts/phase2-seams.test.mjs` and 20-seed `auditRspMassBalance`. |
| `runSoIsmctsSearch` | `packages/core/src/cognition/mcts.ts` | Test-only | **WIRED** | Wired live into MCP `odin_solver` `mcts_search` (`packages/mcp/src/tools/cognitiveTools.ts`) whenever `eff.role !== 'creator'` and goal/hidden candidate facts are present, returning `determinizationsSampled` and `worldsAgreementMilli`. Supports `rspModulation` (`mctsExplorationMilli` / `mctsRecommendedDepth`). Verified in `scripts/phase2-seams.test.mjs`. |
| `navmesh` | `packages/core/src/sim/contracts.ts`, `packages/core/src/sim/extensions.ts` | Type-only literal union member | **DEFERRED** (Post-Phase 5) | Optional 2D/3D spatial locomotion domain pack. Out of scope for core NCCLM graph, epistemic, and symbolic reasoning. Explicitly guarded by `DeferredPlannerExtension` (`status: 'not_applicable'`). Annotated with `@deferred` JSDoc in both declaration sites. |

## Supporting Phase 2 Seams Verified Alongside This Inventory

- **RSP bug fixes**: Shared pure-integer `RSP_CATALYST_EA_MULTIPLIER_MILLI = 200` and `RSP_INHIBITOR_EA_MULTIPLIER_MILLI = 2200` across `types.ts`, `rspKineticsEngine.ts`, and `metacognitiveRsp.ts`; normalized tag merging of `activeBuffer` + `coreReservoir` in `evaluateMediumKinetics()`; explicit `overflowSinkPpm` tracking in `diffuseTraces()`.
- **Sensory / Epistemology repurposing**: Tailwind badge strings removed from `packages/core/src/time/`; scores normalized to integer `0..1000` milli; `deriveHeimdallEpistemicLens` and `evaluateEpistemicChannelVisibility` enforce abstract channel visibility (`direct-evidence`, `hearsay`, `inferred`, `sealed`, `tool-verified`); `paranoiaBiasMilli` repurposed into active `[TBD]` verification trigger (`shouldTriggerTbdVerification`).
- **EvidencePacket unification**: `buildEvidencePacket` now scores all visible candidates (no insertion-order break at 16) via `scoreMemorySalience`, CSR `computeSalienceAttention`, `unifyAttentionAndRspParameters`, `MetacognitiveRspEngine` + `injectModulationIntoArena`, `deriveHeimdallEpistemicLens`, and `SensorySystem.predictBehavior` with deterministic `compareCodeUnit` tie-breaking.
