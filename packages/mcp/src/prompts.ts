// @target: /packages/mcp/src/prompts.ts | @lang: typescript | @theory: Prompt Engineering & Neuro-Symbolic Protocols
// @intent: Provide reusable MCP cognitive workflow prompts teaching agents Lid-first navigation, Trivet blind clue inquiry, 6-Valkyrie Hypothesis Tournaments, Rune Descent calibration, and Yggdrasil reconciliation.

import type { McpPromptDefinition } from './protocol';

export function listOdinMcpPrompts(): readonly McpPromptDefinition[] {
  return [
    {
      name: 'ground-with-muninn',
      description: 'Ground an answer or edit in Odin’s Box-and-Lid graph and a token-budgeted @RUNE_CONTEXT 1 horizon.',
      arguments: [
        { name: 'topic', description: 'Focal entity, subsystem, or question to ground.', required: true },
      ],
      render: (args) => ({
        description: `Ground "${args.topic ?? 'current task'}" via Odin Box-and-Lid + Muninn`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Ground your reasoning on "${args.topic ?? 'the current topic'}" using Odin MCP:`,
                '1. Call `odin_huginn` (`action: "search"` or `"lid"`) to inspect 5-pillar Lids first without dumping raw Box prose.',
                '   Pass human titles, symbols, `file::symbol`, aliases, or repo-relative file paths directly (NUIDs are optional — Odin returns `ambiguous_ref` with top-5 candidates if tied).',
                '2. Call `odin_muninn` (`action: "context"`, `maxTokens: 1200`) on the best focal card to compile a `@RUNE_CONTEXT 1` horizon.',
                '3. Only call `odin_huginn` (`action: "open"`) on specific cards whose full Box prose/Rune is strictly required, and preserve every `[TBD]` unknown honestly.',
              ].join('\n'),
            },
          },
        ],
      }),
    },
    {
      name: 'blind-clue-investigate',
      description: 'Solve a mystery, bug, or incomplete graph using Trivet Blind nextBestClue and Bayesian Value-of-Information.',
      arguments: [
        { name: 'question', description: 'Mystery or root-cause question to investigate.', required: true },
      ],
      render: (args) => ({
        description: `Active blind inquiry for "${args.question ?? 'unknown'}"`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Investigate "${args.question ?? 'the root cause'}" with minimum context waste:`,
                '1. Run `odin_solver` (`action: "next_best_clue"`, `queryTarget`) or `bayes_voi` to compute the highest-information clue before opening random boxes.',
                '2. Check constraints deterministically via `odin_solver` (`action: "csp_solve"`).',
                '3. Before running partial test suites, call `odin_solver` (`action: "breaker_plan"`, `changedPaths`) or `scripts/breaker-board.mjs`; always run `M0:master` before commit/PR (LOTO rule).',
                '4. Report proven facts vs remaining `[TBD]` gaps with cited human titles or NUIDs.',
              ].join('\n'),
            },
          },
        ],
      }),
    },
    {
      name: 'hypothesis-tournament',
      description: 'Pit competing root-cause or research hypotheses in a 6-Valkyrie Tournament and discover Convergent Bridges.',
      arguments: [
        { name: 'goal', description: 'Competing question or thesis to test.', required: true },
      ],
      render: (args) => ({
        description: `6-Valkyrie Hypothesis Tournament on "${args.goal ?? 'vault'}"`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Evaluate competing hypotheses for "${args.goal ?? 'the problem'}" without mutating canon:`,
                '1. Call `odin_valkyrie` (`action: "tournament"`, `goal`) so Róta, Skuld, Sigrún, Brynhildr, Eir, and Freya score hypotheses against visible canon.',
                '2. Call `odin_synthesis` (`action: "synthesize_ideas"`) to surface Convergent Bridges and Dialectical Tensions.',
                '3. Only promote a verified winning change via `odin_valkyrie` (`action: "promote"`) under a single undoable `batchId`.',
              ].join('\n'),
            },
          },
        ],
      }),
    },
    {
      name: 'calibrated-experiment',
      description: 'Log a falsifiable Rune Descent probability prediction BEFORE running a test/check, then score Brier calibration.',
      arguments: [
        { name: 'hypothesis', description: 'Falsifiable statement being tested.', required: true },
      ],
      render: (args) => ({
        description: `Rune Descent calibrated test for "${args.hypothesis ?? 'experiment'}"`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Run a calibrated experiment for: "${args.hypothesis ?? 'hypothesis'}"`,
                '1. BEFORE inspecting the outcome or running the test, call `odin_crucible` (`action: "predict"`, `statement`, `probabilityMilli` 0..1000).',
                '2. Execute the verification / check.',
                '3. Call `odin_crucible` (`action: "score_outcome"`, `predictionId`, `outcome: true|false`) to update Odin’s Brier/ECE calibration and `ConceptHabitOverlay`.',
              ].join('\n'),
            },
          },
        ],
      }),
    },
    {
      name: 'ingest-and-reconcile',
      description: 'Ingest new documents through Yggdrasil, resolve [TBD] whispers as Transducer, and run Canon Reconciler.',
      arguments: [
        { name: 'sourceTitle', description: 'Title of the source material.', required: false },
      ],
      render: (args) => ({
        description: `Ingest & reconcile "${args.sourceTitle ?? 'new material'}"`,
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: [
                `Assimilate "${args.sourceTitle ?? 'the provided text'}" cleanly into Odin:`,
                '1. Call `odin_yggdrasil` (`action: "ingest"`) to chunk-ingest entities and SVO links.',
                '2. Call `odin_yggdrasil` (`action: "agenda"` -> `"inspect_gap"` -> `"resolve_whisper"`) acting as the linguistic transducer so Odin’s Proprioception Gate verifies every new concept.',
                '3. Call `odin_synthesis` (`action: "reconcile_canon"`) to check for missing cross-links or contradictions.',
              ].join('\n'),
            },
          },
        ],
      }),
    },
  ];
}
