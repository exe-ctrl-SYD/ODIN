// @target: /packages/core/src/tags/packs/voidRndSystems.ts [new file] | @lang: typescript | @theory: Modular Systems, Science & Red-Team Tag Pack
// @intent: Void R&D 42 zero-overlap Behavior-Tree tags split into Wave 1 (10 high-safety default tags) and Wave 2 (32 opt-in tags), plus 21 unactivated Parking-Lot candidates.

import type { ActionPrivacyBoundary, ActionRiskTier, TagActionSpec, TagBehaviorBundle } from '../tagActionBehaviors';

type CompactAction = [
  id: string,
  label: string,
  cost: number,
  risk: ActionRiskTier,
  confirm: boolean,
  privacy?: ActionPrivacyBoundary,
];

function mkBundle(
  packId: 'voidRndWave1' | 'voidRndWave2',
  wave: 1 | 2,
  tag: string,
  category: string,
  summary: string,
  defs: readonly CompactAction[],
): TagBehaviorBundle {
  const actions: TagActionSpec[] = defs.map(([actionId, label, cost, riskTier, requiresConfirm, privacyBoundary]) => ({
    actionId,
    label,
    category,
    cost,
    preconditions: {},
    effects: riskTier === 'read_only' ? {} : { [`${actionId.replace(/^@ACT:/, '')}_done`]: true },
    description: `${label} (${category})`,
    safety: {
      riskTier,
      requiresConfirm,
      privacyBoundary: privacyBoundary ?? 'public',
      packId,
    },
  }));
  const first = actions[0];
  return {
    tag,
    domain: category,
    summary,
    packId,
    wave,
    actions,
    tree: {
      kind: 'action',
      id: `${tag.slice(1)}_root`,
      actionId: first.actionId,
      label: first.label,
    },
  };
}

/** 10 high-safety Void R&D tags enabled by default in Wave 1. */
export const VOID_RND_WAVE1_BUNDLES: readonly TagBehaviorBundle[] = [
  mkBundle('voidRndWave1', 1, '#quarantined', 'bio_homeostasis', 'Unverified claim or proposal held in shadow isolation.', [
    ['@ACT:inspect_citations', 'Inspect Citations', 1, 'read_only', false],
    ['@ACT:release_to_canon', 'Release To Canon', 2, 'confirm_required', true],
    ['@ACT:purge_quarantine', 'Purge Quarantine', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave1', 1, '#contested_claim', 'knowledge_cartography', 'Two sources disagree on a fact or state value.', [
    ['@ACT:split_positions', 'Split Positions', 1, 'read_only', false],
    ['@ACT:cite_opposing_sources', 'Cite Opposing Sources', 1, 'read_only', false],
    ['@ACT:open_arbitration', 'Open Arbitration', 1, 'stage_proposal', false],
    ['@ACT:hold_canon_write', 'Hold Canon Write', 1, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave1', 1, '#hearsay_only', 'knowledge_cartography', 'Assertion backed only by a single secondhand source.', [
    ['@ACT:tag_speaker_bound', 'Tag Speaker Bound', 1, 'read_only', false],
    ['@ACT:request_primary_source', 'Request Primary Source', 1, 'read_only', false],
    ['@ACT:quarantine_to_shadow', 'Quarantine To Shadow', 1, 'stage_proposal', false],
    ['@ACT:downgrade_to_hypothesis', 'Downgrade To Hypothesis', 1, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave1', 1, '#blindspot', 'knowledge_cartography', 'Named [TBD] question checked against existing passages.', [
    ['@ACT:log_checked_sources', 'Log Checked Sources', 1, 'read_only', false],
    ['@ACT:emit_gap_packet', 'Emit Gap Packet', 1, 'read_only', false],
    ['@ACT:rank_next_probe', 'Rank Next Probe', 1, 'read_only', false],
    ['@ACT:guard_no_fabrication', 'Guard No Fabrication', 1, 'read_only', false],
  ]),
  mkBundle('voidRndWave1', 1, '#evidence_anchor', 'knowledge_cartography', 'Multi-source verified landmark with pinned provenance hash.', [
    ['@ACT:pin_citation_receipt', 'Pin Citation Receipt', 1, 'read_only', false],
    ['@ACT:verify_content_hash', 'Verify Content Hash', 1, 'read_only', false],
    ['@ACT:link_dependent_claims', 'Link Dependent Claims', 1, 'stage_proposal', false],
    ['@ACT:flag_downstream_on_drift', 'Flag Downstream On Drift', 1, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave1', 1, '#shadow_run', 'sim_prototyping', 'Dry-run rehearsal on a copy before touching live canon.', [
    ['@ACT:spawn_shadow_copy', 'Spawn Shadow Copy', 1, 'stage_proposal', false],
    ['@ACT:run_shadow_tick', 'Run Shadow Tick', 1, 'stage_proposal', false],
    ['@ACT:diff_against_live', 'Diff Against Live', 1, 'read_only', false],
    ['@ACT:discard_shadow', 'Discard Shadow', 1, 'stage_proposal', false],
  ]),
  mkBundle('voidRndWave1', 1, '#replay_verified', 'sim_prototyping', 'Deterministic recipe matching byte-for-byte across reruns.', [
    ['@ACT:rerun_same_seed', 'Rerun Same Seed', 1, 'read_only', false],
    ['@ACT:compare_content_hash', 'Compare Content Hash', 1, 'read_only', false],
    ['@ACT:pin_golden_baseline', 'Pin Golden Baseline', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave1', 1, '#tripwire_armed', 'sim_prototyping', 'Pre-registered stop-rule halting on invariant breach.', [
    ['@ACT:eval_invariants', 'Eval Invariants', 1, 'read_only', false],
    ['@ACT:halt_on_breach', 'Halt On Breach', 1, 'stage_proposal', false],
    ['@ACT:capture_breach_trace', 'Capture Breach Trace', 1, 'read_only', false],
  ]),
  mkBundle('voidRndWave1', 1, '#leakage_risk', 'red_team_method', 'Sealed key or held-out test set guarded against reads.', [
    ['@ACT:enforce_sealed_barrier', 'Enforce Sealed Barrier', 1, 'privacy_restricted', true, 'sealed'],
    ['@ACT:audit_leakage_access_log', 'Audit Leakage Access Log', 1, 'privacy_restricted', true, 'sealed'],
    ['@ACT:quarantine_contaminated_run', 'Quarantine Contaminated Run', 2, 'privacy_restricted', true, 'sealed'],
  ]),
  mkBundle('voidRndWave1', 1, '#quota_throttled', 'sim_prototyping', 'Work bound by hard compute, heap, token, or call ceiling.', [
    ['@ACT:check_headroom', 'Check Headroom', 1, 'read_only', false],
    ['@ACT:throttle_step_rate', 'Throttle Step Rate', 1, 'stage_proposal', false],
    ['@ACT:pause_at_ceiling', 'Pause At Ceiling', 1, 'stage_proposal', false],
    ['@ACT:log_cost_receipt', 'Log Cost Receipt', 1, 'read_only', false],
  ]),
];

/** 32 remaining Void R&D tags offered as opt-in Wave 2 pack. */
export const VOID_RND_WAVE2_BUNDLES: readonly TagBehaviorBundle[] = [
  // Emergence & Complexity (6)
  mkBundle('voidRndWave2', 2, '#runaway_loop', 'emergence', 'Self-amplifying feedback cycle lacking a brake.', [
    ['@ACT:trace_loop_cycle', 'Trace Loop Cycle', 1, 'read_only', false],
    ['@ACT:insert_damping_cap', 'Insert Damping Cap', 2, 'confirm_required', true],
    ['@ACT:freeze_amplifiers', 'Freeze Amplifiers', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#chokepoint', 'emergence', 'High fan-in/fan-out hub saturating multiple streams.', [
    ['@ACT:audit_fan_in', 'Audit Fan In', 1, 'read_only', false],
    ['@ACT:split_queue', 'Split Queue', 2, 'confirm_required', true],
    ['@ACT:route_bypass', 'Route Bypass', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#tipping_edge', 'emergence', 'System near a phase cliff where a small nudge flips regime.', [
    ['@ACT:measure_margin_to_cliff', 'Measure Margin To Cliff', 1, 'read_only', false],
    ['@ACT:run_perturbation_probe', 'Run Perturbation Probe', 1, 'stage_proposal', false],
    ['@ACT:stage_buffer', 'Stage Buffer', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#tight_coupling', 'emergence', 'Zero-slack chain where one slip propagates immediately.', [
    ['@ACT:map_blast_radius', 'Map Blast Radius', 1, 'read_only', false],
    ['@ACT:insert_firebreak', 'Insert Firebreak', 2, 'confirm_required', true],
    ['@ACT:decouple_schedule', 'Decouple Schedule', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#regime_shift', 'emergence', 'Old rules stopped holding after entering a new state.', [
    ['@ACT:snapshot_old_regime', 'Snapshot Old Regime', 1, 'read_only', false],
    ['@ACT:invalidate_stale_assumptions', 'Invalidate Stale Assumptions', 2, 'confirm_required', true],
    ['@ACT:open_recalibration', 'Open Recalibration', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#oscillator', 'emergence', 'System swinging between extremes from delayed feedback.', [
    ['@ACT:measure_lag_period', 'Measure Lag Period', 1, 'read_only', false],
    ['@ACT:shorten_feedback_delay', 'Shorten Feedback Delay', 2, 'confirm_required', true],
    ['@ACT:set_deadband', 'Set Deadband', 2, 'confirm_required', true],
  ]),
  // Bio-Mimicry & Homeostasis (5 remaining)
  mkBundle('voidRndWave2', 2, '#dormant', 'bio_homeostasis', 'Suspended node conserving attention until a wake cue fires.', [
    ['@ACT:set_wake_trigger', 'Set Wake Trigger', 1, 'stage_proposal', false],
    ['@ACT:freeze_reminders', 'Freeze Reminders', 1, 'stage_proposal', false],
    ['@ACT:wake_node', 'Wake Node', 1, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#recovery_debt', 'bio_homeostasis', 'Depleted capacity after sustained heavy load.', [
    ['@ACT:cap_daily_load', 'Cap Daily Load', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:schedule_recovery_block', 'Schedule Recovery Block', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:defer_nonessential', 'Defer Nonessential', 1, 'privacy_restricted', true, 'private'],
  ]),
  mkBundle('voidRndWave2', 2, '#shed_candidate', 'bio_homeostasis', 'Superseded workflow ready for retirement.', [
    ['@ACT:extract_reusable_parts', 'Extract Reusable Parts', 1, 'read_only', false],
    ['@ACT:archive_and_prune', 'Archive And Prune', 2, 'confirm_required', true],
    ['@ACT:sever_links', 'Sever Links', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#parasitic_load', 'bio_homeostasis', 'Recurring obligation draining more energy than it returns.', [
    ['@ACT:audit_cost_return', 'Audit Cost Return', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:cap_host_budget', 'Cap Host Budget', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:decouple_link', 'Decouple Link', 2, 'privacy_restricted', true, 'private'],
  ]),
  mkBundle('voidRndWave2', 2, '#sleep_consolidate', 'bio_homeostasis', 'Raw notes queued for overnight distillation.', [
    ['@ACT:replay_and_cluster', 'Replay And Cluster', 1, 'read_only', false],
    ['@ACT:stage_sleep_proposal', 'Stage Sleep Proposal', 1, 'stage_proposal', false],
    ['@ACT:clear_scratch_buffer', 'Clear Scratch Buffer', 2, 'confirm_required', true],
  ]),
  // Physical Chemistry & Dynamics (6)
  mkBundle('voidRndWave2', 2, '#high_barrier', 'physical_chemistry', 'High startup-cost task stalling before first motion.', [
    ['@ACT:lower_barrier_step', 'Lower Barrier Step', 1, 'stage_proposal', false],
    ['@ACT:allocate_charge', 'Allocate Charge', 1, 'confirm_required', true],
    ['@ACT:pair_catalyst', 'Pair Catalyst', 1, 'read_only', false],
  ]),
  mkBundle('voidRndWave2', 2, '#catalyst', 'physical_chemistry', 'Reusable facilitator lowering barriers without consumption.', [
    ['@ACT:bind_to_barrier', 'Bind To Barrier', 1, 'read_only', false],
    ['@ACT:measure_speedup', 'Measure Speedup', 1, 'read_only', false],
    ['@ACT:release_unchanged', 'Release Unchanged', 1, 'read_only', false],
  ]),
  mkBundle('voidRndWave2', 2, '#saturated', 'physical_chemistry', 'Queue or lane at capacity with zero added throughput.', [
    ['@ACT:cap_inflow', 'Cap Inflow', 1, 'stage_proposal', false],
    ['@ACT:drain_to_sink', 'Drain To Sink', 2, 'confirm_required', true],
    ['@ACT:rebalance_gradient', 'Rebalance Gradient', 1, 'stage_proposal', false],
  ]),
  mkBundle('voidRndWave2', 2, '#exothermic', 'physical_chemistry', 'Spiral generating more urgency per action than it resolves.', [
    ['@ACT:insert_quench', 'Insert Quench', 1, 'stage_proposal', false],
    ['@ACT:route_to_heat_sink', 'Route To Heat Sink', 2, 'confirm_required', true],
    ['@ACT:enforce_refractory_gap', 'Enforce Refractory Gap', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#volatile', 'physical_chemistry', 'Perishable lead or idea decaying rapidly.', [
    ['@ACT:stabilize_to_reservoir', 'Stabilize To Reservoir', 1, 'confirm_required', true],
    ['@ACT:act_before_half_life', 'Act Before Half Life', 1, 'stage_proposal', false],
    ['@ACT:log_decay_sink', 'Log Decay Sink', 1, 'read_only', false],
  ]),
  mkBundle('voidRndWave2', 2, '#buffered', 'physical_chemistry', 'Reserve or mediator absorbing shocks without swinging.', [
    ['@ACT:absorb_spike', 'Absorb Spike', 1, 'stage_proposal', false],
    ['@ACT:check_buffer_margin', 'Check Buffer Margin', 1, 'read_only', false],
    ['@ACT:replenish_buffer', 'Replenish Buffer', 2, 'confirm_required', true],
  ]),
  // Knowledge Cartography (2 remaining)
  mkBundle('voidRndWave2', 2, '#cognitive_load_cap', 'knowledge_cartography', 'Active brief holding more concurrent threads than working memory.', [
    ['@ACT:collapse_to_zoom_1', 'Collapse To Zoom 1', 1, 'read_only', false],
    ['@ACT:chunk_into_submaps', 'Chunk Into Submaps', 1, 'stage_proposal', false],
    ['@ACT:surface_top_salience', 'Surface Top Salience', 1, 'read_only', false],
    ['@ACT:defer_low_salience', 'Defer Low Salience', 1, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#lens_shift', 'knowledge_cartography', 'Switching viewpoint while strictly keeping sealed redaction.', [
    ['@ACT:bind_narrator_view', 'Bind Narrator View', 1, 'read_only', false],
    ['@ACT:filter_by_epistemic_perm', 'Filter By Epistemic Perm', 1, 'read_only', false],
    ['@ACT:translate_to_plain_brief', 'Translate To Plain Brief', 1, 'read_only', false],
    ['@ACT:diff_belief_vs_canon', 'Diff Belief vs Canon', 1, 'read_only', false],
  ]),
  // Cross-Domain Analogies (6)
  mkBundle('voidRndWave2', 2, '#carnet_bonded', 'cross_domain_analogies', 'Asset loaned across trust boundary under return manifest.', [
    ['@ACT:stamp_exit_manifest', 'Stamp Exit Manifest', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:quarantine_return', 'Quarantine Return', 1, 'stage_proposal', false],
    ['@ACT:audit_return_diff', 'Audit Return Diff', 1, 'read_only', false],
    ['@ACT:revoke_transit_bond', 'Revoke Transit Bond', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#sacrificial_fuse', 'cross_domain_analogies', 'Expendable cap tripping first to protect core systems.', [
    ['@ACT:trip_breaker', 'Trip Breaker', 1, 'stage_proposal', false],
    ['@ACT:isolate_downstream', 'Isolate Downstream', 1, 'stage_proposal', false],
    ['@ACT:inspect_blow_cause', 'Inspect Blow Cause', 1, 'read_only', false],
    ['@ACT:install_fresh_fuse', 'Install Fresh Fuse', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#keystone_load', 'cross_domain_analogies', 'Single load-bearing pillar supporting multiple dependencies.', [
    ['@ACT:map_load_fanout', 'Map Load Fanout', 1, 'read_only', false],
    ['@ACT:place_temporary_shoring', 'Place Temporary Shoring', 1, 'stage_proposal', false],
    ['@ACT:simulate_removal_collapse', 'Simulate Removal Collapse', 1, 'read_only', false],
    ['@ACT:split_load_bearing', 'Split Load Bearing', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#dry_dock_refit', 'cross_domain_analogies', 'Asset pulled offline for structural overhaul.', [
    ['@ACT:haul_offline', 'Haul Offline', 2, 'confirm_required', true],
    ['@ACT:strip_to_hull', 'Strip To Hull', 2, 'confirm_required', true],
    ['@ACT:run_sea_trial', 'Run Sea Trial', 1, 'stage_proposal', false],
    ['@ACT:relaunch_to_service', 'Relaunch To Service', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#canary_sentinel', 'cross_domain_analogies', 'Low-cost early-warning probe watched for drift.', [
    ['@ACT:deploy_canary_probe', 'Deploy Canary Probe', 2, 'privacy_restricted', true, 'private'],
    ['@ACT:poll_vital_sign', 'Poll Vital Sign', 1, 'read_only', false],
    ['@ACT:sound_drift_alarm', 'Sound Drift Alarm', 1, 'read_only', false],
    ['@ACT:pull_main_crew', 'Pull Main Crew', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#sourdough_starter', 'cross_domain_analogies', 'Living template kept viable through periodic feeding.', [
    ['@ACT:feed_culture', 'Feed Culture', 1, 'stage_proposal', false],
    ['@ACT:split_daughter_copy', 'Split Daughter Copy', 1, 'stage_proposal', false],
    ['@ACT:chill_to_dormant', 'Chill To Dormant', 1, 'stage_proposal', false],
    ['@ACT:discard_spoiled_batch', 'Discard Spoiled Batch', 2, 'confirm_required', true],
  ]),
  // Simulation & Prototyping (2 remaining)
  mkBundle('voidRndWave2', 2, '#branch_fork', 'sim_prototyping', 'Counterfactual split testing competing plans side by side.', [
    ['@ACT:fork_with_seed', 'Fork With Seed', 1, 'stage_proposal', false],
    ['@ACT:run_one_more_seed', 'Run One More Seed', 1, 'stage_proposal', false],
    ['@ACT:compare_branch_scoreboard', 'Compare Branch Scoreboard', 1, 'read_only', false],
    ['@ACT:retire_branch', 'Retire Branch', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#test_rig', 'sim_prototyping', 'Disposable harness built to test one claim then retire.', [
    ['@ACT:load_fixture_set', 'Load Fixture Set', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:run_rig_scoreboard', 'Run Rig Scoreboard', 1, 'read_only', false],
    ['@ACT:export_run_trace', 'Export Run Trace', 1, 'read_only', false],
    ['@ACT:retire_rig', 'Retire Rig', 2, 'confirm_required', true],
  ]),
  // Experimental Method & Red-Teaming (5 remaining)
  mkBundle('voidRndWave2', 2, '#preregistered', 'red_team_method', 'Pass/fail marks hash-locked before a trial starts.', [
    ['@ACT:lock_pass_marks_hash', 'Lock Pass Marks Hash', 1, 'stage_proposal', false],
    ['@ACT:verify_marks_unchanged', 'Verify Marks Unchanged', 1, 'read_only', false],
    ['@ACT:score_against_locked_marks', 'Score Against Locked Marks', 1, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#control_arm', 'red_team_method', 'Simplest competing baseline run at equal budget.', [
    ['@ACT:bind_equal_budget', 'Bind Equal Budget', 1, 'read_only', false],
    ['@ACT:run_control_parity', 'Run Control Parity', 1, 'read_only', false],
    ['@ACT:compute_lift_over_control', 'Compute Lift Over Control', 1, 'read_only', false],
  ]),
  mkBundle('voidRndWave2', 2, '#ablation_target', 'red_team_method', 'Single factor slated for temporary removal to test lift.', [
    ['@ACT:disable_single_factor', 'Disable Single Factor', 1, 'stage_proposal', false],
    ['@ACT:measure_ablation_delta', 'Measure Ablation Delta', 1, 'read_only', false],
    ['@ACT:restore_factor', 'Restore Factor', 2, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#goodhart_trap', 'red_team_method', 'Metric rising while secondary guardrails degrade.', [
    ['@ACT:check_secondary_guardrails', 'Check Secondary Guardrails', 1, 'read_only', false],
    ['@ACT:flag_metric_divergence', 'Flag Metric Divergence', 1, 'read_only', false],
    ['@ACT:rotate_audit_sample', 'Rotate Audit Sample', 1, 'confirm_required', true],
  ]),
  mkBundle('voidRndWave2', 2, '#adversarial_probe', 'red_team_method', 'Crafted edge case or stress test to break a plan.', [
    ['@ACT:generate_boundary_case', 'Generate Boundary Case', 1, 'read_only', false],
    ['@ACT:run_redteam_attack', 'Run Redteam Attack', 2, 'confirm_required', true],
    ['@ACT:log_failure_receipt', 'Log Failure Receipt', 1, 'stage_proposal', false],
  ]),
];

export interface ParkingLotTagCandidate {
  readonly tag: string;
  readonly lens: string;
  readonly revivalTrigger: string;
}

/** 21 deferred Void R&D tag candidates preserved unactivated (never registered in active bundles). */
export const VOID_RND_PARKING_LOT_TAGS: readonly ParkingLotTagCandidate[] = [
  { tag: '#echo_chamber', lens: 'emergence', revivalTrigger: 'Multi-source web/research feeds need mirror-collapsing actions.' },
  { tag: '#attractor_basin', lens: 'emergence', revivalTrigger: 'Multi-month trajectory logs exist.' },
  { tag: '#keystone_node', lens: 'emergence', revivalTrigger: 'Sleep runs automated node-ablation sweeps.' },
  { tag: '#quorum_needed', lens: 'bio_homeostasis', revivalTrigger: 'Multi-agent/team consensus thresholds become core.' },
  { tag: '#symbiotic_pair', lens: 'bio_homeostasis', revivalTrigger: 'Bidirectional resource-exchange ledgers exist.' },
  { tag: '#epigenetic_switch', lens: 'bio_homeostasis', revivalTrigger: 'Users want visible mode-switch tags.' },
  { tag: '#inhibitor', lens: 'physical_chemistry', revivalTrigger: 'Partial rate-reduction distinct from hard blocks is needed.' },
  { tag: '#phase_change', lens: 'physical_chemistry', revivalTrigger: 'Single-card transitions need latent-heat accounting.' },
  { tag: '#osmotic', lens: 'physical_chemistry', revivalTrigger: 'Multi-shard transport permeability controls exist.' },
  { tag: '#schema_jargon_alert', lens: 'knowledge_cartography', revivalTrigger: 'Curated glossary table exists for exact-match lookups.' },
  { tag: '#reader_expectation', lens: 'knowledge_cartography', revivalTrigger: 'LoreEngine narrative-arc modeling post-M3.' },
  { tag: '#memory_decay_due', lens: 'knowledge_cartography', revivalTrigger: 'Explicit human spaced-repetition schedule added.' },
  { tag: '#relay_baton', lens: 'cross_domain_analogies', revivalTrigger: 'Timed handoff windows invalidate dropped tokens.' },
  { tag: '#annealing_kiln', lens: 'cross_domain_analogies', revivalTrigger: 'Mandatory cooldown lock before canon commits.' },
  { tag: '#ballast_trim', lens: 'cross_domain_analogies', revivalTrigger: 'Deterministic sibling capacity-imbalance gauge added.' },
  { tag: '#ablation_switch', lens: 'sim_prototyping', revivalTrigger: 'Live organ toggle board exposed to end users.' },
  { tag: '#chaos_fault', lens: 'sim_prototyping', revivalTrigger: 'Dedicated fault-injection drill mode added.' },
  { tag: '#warm_start', lens: 'sim_prototyping', revivalTrigger: 'Multi-day pausable simulations become common.' },
  { tag: '#single_seed_mirage', lens: 'red_team_method', revivalTrigger: 'Un-replicated one-off runs promoted routinely.' },
  { tag: '#p_hack_drift', lens: 'red_team_method', revivalTrigger: 'Full exploratory hypothesis counts logged per claim.' },
  { tag: '#straw_baseline', lens: 'red_team_method', revivalTrigger: 'Automated baseline-strength scoring added.' },
];
