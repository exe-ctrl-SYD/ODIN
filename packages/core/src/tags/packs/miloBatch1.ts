// @target: /packages/core/src/tags/packs/miloBatch1.ts [new file] | @lang: typescript | @theory: Modular Behavior-Tree Tag Pack
// @intent: Wave 1 Milo Batch 1 pack — 36 everyday & work-ops tags with deterministic Behavior Trees and fail-closed ActionSafetyMeta.

import type { ActionPrivacyBoundary, ActionRiskTier, TagActionSpec, TagBehaviorBundle } from '../tagActionBehaviors';

const PACK_ID = 'miloBatch1' as const;

type CompactAction = [
  id: string,
  label: string,
  cost: number,
  risk: ActionRiskTier,
  confirm: boolean,
  privacy?: ActionPrivacyBoundary,
  blockedBy?: readonly string[],
];

function mkBundle(tag: string, category: string, summary: string, defs: readonly CompactAction[]): TagBehaviorBundle {
  const actions: TagActionSpec[] = defs.map(([actionId, label, cost, riskTier, requiresConfirm, privacyBoundary, blockedBy]) => ({
    actionId,
    label,
    category,
    cost,
    preconditions: {},
    effects: riskTier === 'read_only' ? {} : { [`${actionId.replace(/^@ACT:/, '')}_done`]: true },
    ...(blockedBy && blockedBy.length > 0 ? { blockedBy } : {}),
    description: `${label} (${category})`,
    safety: {
      riskTier,
      requiresConfirm,
      privacyBoundary: privacyBoundary ?? 'public',
      packId: PACK_ID,
    },
  }));
  const first = actions[0];
  return {
    tag,
    domain: category,
    summary,
    packId: PACK_ID,
    wave: 1,
    actions,
    tree: {
      kind: 'action',
      id: `${tag.slice(1)}_root`,
      actionId: first.actionId,
      label: first.label,
    },
  };
}

/** 36 zero-overlap Wave 1 tags (Everyday & Work Ops). */
export const MILO_BATCH_1_BUNDLES: readonly TagBehaviorBundle[] = [
  // Everyday Workflows (5)
  mkBundle('#quick_hit', 'everyday_workflows', 'Under-5-minute task to knock out between blocks.', [
    ['@ACT:batch_with_similar', 'Batch With Similar', 1, 'read_only', false],
    ['@ACT:start_5m_timer', 'Start 5m Timer', 1, 'stage_proposal', false],
    ['@ACT:mark_done_now', 'Mark Done Now', 1, 'confirm_required', true],
  ]),
  mkBundle('#waiting_on', 'everyday_workflows', 'Blocked externally until someone replies, ships, or approves.', [
    ['@ACT:set_followup_timer', 'Set Followup Timer', 1, 'stage_proposal', false],
    ['@ACT:check_status_thread', 'Check Status Thread', 1, 'read_only', false],
    ['@ACT:draft_nudge', 'Draft Nudge', 1, 'stage_proposal', true],
  ]),
  mkBundle('#batchable', 'everyday_workflows', 'Small repetitive items best cleared in one sweep.', [
    ['@ACT:group_into_sweep', 'Group Into Sweep', 1, 'read_only', false],
    ['@ACT:schedule_batch_slot', 'Schedule Batch Slot', 1, 'stage_proposal', false],
    ['@ACT:run_checklist', 'Run Checklist', 1, 'read_only', false],
  ]),
  mkBundle('#time_boxed', 'everyday_workflows', 'Must happen inside a fixed clock window or expires.', [
    ['@ACT:block_calendar_window', 'Block Calendar Window', 1, 'confirm_required', true],
    ['@ACT:set_hard_stop_alarm', 'Set Hard Stop Alarm', 1, 'stage_proposal', false],
    ['@ACT:escalate_if_missed', 'Escalate If Missed', 1, 'stage_proposal', false],
  ]),
  mkBundle('#morning_mise', 'everyday_workflows', 'Prep step that stages materials for a later block.', [
    ['@ACT:stage_materials', 'Stage Materials', 1, 'stage_proposal', false],
    ['@ACT:verify_prereqs', 'Verify Prereqs', 1, 'read_only', false],
    ['@ACT:queue_for_next_session', 'Queue For Next Session', 1, 'stage_proposal', false],
  ]),
  // Software / Project Dev (6)
  mkBundle('#triage', 'software_dev', 'Incoming bug or failure not yet reproduced or sized.', [
    ['@ACT:reproduce_minimal', 'Reproduce Minimal', 1, 'read_only', false],
    ['@ACT:classify_severity', 'Classify Severity', 1, 'stage_proposal', false],
    ['@ACT:assign_owner', 'Assign Owner', 1, 'confirm_required', true],
  ]),
  mkBundle('#ship_gate', 'software_dev', 'Release-ready work waiting on final pre-launch checks.', [
    ['@ACT:run_preflight_checks', 'Run Preflight Checks', 1, 'read_only', false],
    ['@ACT:generate_changelog', 'Generate Changelog', 1, 'stage_proposal', false],
    ['@ACT:trigger_deploy', 'Trigger Deploy', 2, 'confirm_required', true],
  ]),
  mkBundle('#tech_debt', 'software_dev', 'Working code or process needing cleanup before it bites.', [
    ['@ACT:estimate_blast_radius', 'Estimate Blast Radius', 1, 'read_only', false],
    ['@ACT:schedule_refactor_slot', 'Schedule Refactor Slot', 1, 'stage_proposal', false],
    ['@ACT:link_affected_modules', 'Link Affected Modules', 1, 'read_only', false],
  ]),
  mkBundle('#smoke_test', 'software_dev', 'Fast pass/fail verification run after a change.', [
    ['@ACT:run_test_suite', 'Run Test Suite', 1, 'confirm_required', true],
    ['@ACT:compare_replay_hash', 'Compare Replay Hash', 1, 'read_only', false],
    ['@ACT:log_pass_fail', 'Log Pass/Fail', 1, 'stage_proposal', false],
  ]),
  mkBundle('#blocked_chain', 'software_dev', 'Stuck on an internal prerequisite card that must finish first.', [
    ['@ACT:surface_root_blocker', 'Surface Root Blocker', 1, 'read_only', false],
    ['@ACT:reorder_queue', 'Reorder Queue', 1, 'stage_proposal', false],
    ['@ACT:notify_blocker_owner', 'Notify Blocker Owner', 1, 'confirm_required', true],
  ]),
  mkBundle('#rollback_ready', 'software_dev', 'Live change carrying an explicit undo path.', [
    ['@ACT:snapshot_current_state', 'Snapshot Current State', 1, 'read_only', false],
    ['@ACT:verify_undo_script', 'Verify Undo Script', 1, 'read_only', false],
    ['@ACT:execute_rollback', 'Execute Rollback', 2, 'confirm_required', true],
  ]),
  // Household / Life Admin (5)
  mkBundle('#recurring_bill', 'household_admin', 'Repeating charge, subscription, or renewal with a due date.', [
    ['@ACT:verify_amount_change', 'Verify Amount Change', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:set_renewal_alert', 'Set Renewal Alert', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:flag_for_cancel', 'Flag For Cancel', 1, 'privacy_restricted', true, 'private'],
  ]),
  mkBundle('#restock', 'household_admin', 'Consumable household or pantry item running low.', [
    ['@ACT:add_to_shopping_list', 'Add To Shopping List', 1, 'stage_proposal', false],
    ['@ACT:check_usual_vendor', 'Check Usual Vendor', 1, 'read_only', false],
    ['@ACT:set_par_level', 'Set Par Level', 1, 'confirm_required', true],
  ]),
  mkBundle('#upkeep', 'household_admin', 'Preventive home, vehicle, or gear maintenance on a cadence.', [
    ['@ACT:log_service_date', 'Log Service Date', 1, 'stage_proposal', false],
    ['@ACT:schedule_next_interval', 'Schedule Next Interval', 1, 'stage_proposal', false],
    ['@ACT:fetch_manual_or_spec', 'Fetch Manual Or Spec', 1, 'read_only', false],
  ]),
  mkBundle('#appointment', 'household_admin', 'Scheduled visit with a person, clinic, or office.', [
    ['@ACT:add_travel_buffer', 'Add Travel Buffer', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:pack_required_docs', 'Pack Required Docs', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:confirm_24h_prior', 'Confirm 24h Prior', 1, 'privacy_restricted', true, 'private'],
  ]),
  mkBundle('#paperwork', 'household_admin', 'Official form, tax doc, ID, or legal filing with a deadline.', [
    ['@ACT:extract_due_date', 'Extract Due Date', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:list_required_attachments', 'List Required Attachments', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:archive_signed_copy', 'Archive Signed Copy', 1, 'privacy_restricted', true, 'private'],
  ]),
  // Creative / Worldbuilding (5)
  mkBundle('#seed_spark', 'creative', 'Raw creative fragment, hook, or what-if not yet shaped.', [
    ['@ACT:link_to_theme', 'Link To Theme', 1, 'stage_proposal', false],
    ['@ACT:ask_three_probing_qs', 'Ask Three Probing Qs', 1, 'read_only', false],
    ['@ACT:park_in_idea_jar', 'Park In Idea Jar', 1, 'stage_proposal', false],
  ]),
  mkBundle('#rough_draft', 'creative', 'Active scene or chapter getting words down without editing.', [
    ['@ACT:open_distraction_free', 'Open Distraction Free', 1, 'read_only', false],
    ['@ACT:track_word_target', 'Track Word Target', 1, 'read_only', false],
    ['@ACT:mark_tbd_placeholders', 'Mark TBD Placeholders', 1, 'stage_proposal', false],
  ]),
  mkBundle('#polish_pass', 'creative', 'Completed draft ready for line-editing, pacing, and voice.', [
    ['@ACT:flag_repetition_and_drag', 'Flag Repetition And Drag', 1, 'read_only', false],
    ['@ACT:check_voice_consistency', 'Check Voice Consistency', 1, 'read_only', false],
    ['@ACT:read_aloud_preview', 'Read Aloud Preview', 1, 'read_only', false],
  ]),
  mkBundle('#canon_lock', 'creative', 'Established story fact, rule, or timeline anchor scenes must obey.', [
    ['@ACT:check_contradictions', 'Check Contradictions', 1, 'read_only', false],
    ['@ACT:list_dependent_scenes', 'List Dependent Scenes', 1, 'read_only', false],
    ['@ACT:freeze_canon_version', 'Freeze Canon Version', 2, 'confirm_required', true],
  ]),
  mkBundle('#scene_beat', 'creative', 'Concrete dramatic unit with a goal, obstacle, and turn.', [
    ['@ACT:verify_goal_and_turn', 'Verify Goal And Turn', 1, 'read_only', false],
    ['@ACT:check_pov_knowledge', 'Check POV Knowledge', 1, 'read_only', false],
    ['@ACT:slot_into_outline', 'Slot Into Outline', 1, 'stage_proposal', false],
  ]),
  // Decision-Making (5)
  mkBundle('#weighing', 'decisions', 'Open choice between 2+ options with unscored trade-offs.', [
    ['@ACT:build_option_matrix', 'Build Option Matrix', 1, 'read_only', false],
    ['@ACT:list_kill_criteria', 'List Kill Criteria', 1, 'read_only', false],
    ['@ACT:identify_missing_fact', 'Identify Missing Fact', 1, 'read_only', false],
  ]),
  mkBundle('#two_way_door', 'decisions', 'Cheap, reversible bet safe to try now and undo if it flops.', [
    ['@ACT:pick_default_and_start', 'Pick Default And Start', 1, 'stage_proposal', false],
    ['@ACT:set_review_checkpoint', 'Set Review Checkpoint', 1, 'stage_proposal', false],
    ['@ACT:record_rollback_path', 'Record Rollback Path', 1, 'read_only', false],
  ]),
  mkBundle('#one_way_door', 'decisions', 'Irreversible or high-stakes commitment needing a deliberate pause.', [
    ['@ACT:run_premortem', 'Run Premortem', 1, 'read_only', false],
    ['@ACT:enforce_cooling_off', 'Enforce Cooling Off', 1, 'stage_proposal', false],
    ['@ACT:require_explicit_signoff', 'Require Explicit Signoff', 2, 'confirm_required', true],
  ]),
  mkBundle('#parked_bet', 'decisions', 'Idea intentionally shelved with a condition that would revive it.', [
    ['@ACT:attach_revival_trigger', 'Attach Revival Trigger', 1, 'stage_proposal', false],
    ['@ACT:hide_from_active_queue', 'Hide From Active Queue', 1, 'stage_proposal', false],
    ['@ACT:resurface_on_condition', 'Resurface On Condition', 1, 'read_only', false],
  ]),
  mkBundle('#postmortem', 'decisions', 'Finished project or decision ready to harvest lessons from.', [
    ['@ACT:compare_expected_vs_actual', 'Compare Expected vs Actual', 1, 'read_only', false],
    ['@ACT:extract_reusable_rule', 'Extract Reusable Rule', 1, 'stage_proposal', false],
    ['@ACT:archive_run_record', 'Archive Run Record', 1, 'stage_proposal', false],
  ]),
  // Communication (5)
  mkBundle('#draft_outreach', 'communication', 'Outbound message, email, or pitch needing review before sending.', [
    ['@ACT:draft_message_card', 'Draft Message Card', 1, 'stage_proposal', false],
    ['@ACT:check_tone_and_length', 'Check Tone And Length', 1, 'read_only', false],
    ['@ACT:queue_for_send_approval', 'Queue For Send Approval', 2, 'confirm_required', true],
  ]),
  mkBundle('#handoff', 'communication', 'Work package being passed to another person or agent.', [
    ['@ACT:bundle_context_brief', 'Bundle Context Brief', 1, 'read_only', false],
    ['@ACT:state_done_criteria', 'State Done Criteria', 1, 'read_only', false],
    ['@ACT:log_new_owner', 'Log New Owner', 1, 'confirm_required', true],
  ]),
  mkBundle('#sync_agenda', 'communication', 'Live call or meeting needing talking points and follow-up capture.', [
    ['@ACT:pull_open_items_for_person', 'Pull Open Items For Person', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:build_bullet_agenda', 'Build Bullet Agenda', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:extract_action_items', 'Extract Action Items', 1, 'privacy_restricted', true, 'private'],
  ]),
  mkBundle('#needs_feedback', 'communication', 'Artifact waiting on critique or sign-off from a reviewer.', [
    ['@ACT:frame_specific_questions', 'Frame Specific Questions', 1, 'read_only', false],
    ['@ACT:share_review_link', 'Share Review Link', 1, 'confirm_required', true],
    ['@ACT:track_review_comments', 'Track Review Comments', 1, 'read_only', false],
  ]),
  mkBundle('#promise_kept', 'communication', 'Commitment you made to someone else with a due date.', [
    ['@ACT:pin_due_date', 'Pin Due Date', 1, 'stage_proposal', false],
    ['@ACT:link_person_card', 'Link Person Card', 1, 'stage_proposal', false],
    ['@ACT:draft_completion_update', 'Draft Completion Update', 1, 'confirm_required', true],
  ]),
  // System / Data Health (5)
  mkBundle('#stale_drift', 'system_health', 'Card or fact untouched too long that may be outdated.', [
    ['@ACT:flag_for_freshness_check', 'Flag For Freshness Check', 1, 'read_only', false],
    ['@ACT:diff_against_latest_source', 'Diff Against Latest Source', 1, 'read_only', false],
    ['@ACT:archive_if_obsolete', 'Archive If Obsolete', 2, 'confirm_required', true],
  ]),
  mkBundle('#duplicate_suspect', 'system_health', 'Two or more cards likely describing the same entity or task.', [
    ['@ACT:show_side_by_side_diff', 'Show Side By Side Diff', 1, 'read_only', false],
    ['@ACT:stage_merge_preview', 'Stage Merge Preview', 1, 'stage_proposal', false],
    ['@ACT:merge_and_redirect_links', 'Merge And Redirect Links', 2, 'confirm_required', true],
  ]),
  mkBundle('#orphan_node', 'system_health', 'Unlinked card floating outside the knowledge graph.', [
    ['@ACT:suggest_top_3_links', 'Suggest Top 3 Links', 1, 'read_only', false],
    ['@ACT:assign_home_collection', 'Assign Home Collection', 1, 'stage_proposal', false],
    ['@ACT:mark_standalone_ok', 'Mark Standalone Ok', 1, 'stage_proposal', false],
  ]),
  mkBundle('#snapshot_guard', 'system_health', 'Critical state or dataset that must be backed up before edits.', [
    ['@ACT:export_immutable_backup', 'Export Immutable Backup', 1, 'privacy_restricted', true, 'private'],
    ['@ACT:verify_checksum', 'Verify Checksum', 1, 'read_only', false],
    ['@ACT:log_restore_point', 'Log Restore Point', 1, 'stage_proposal', false],
  ]),
  mkBundle('#redacted_vault', 'system_health', 'Secrets, PII, health, financial, or private-only notes.', [
    ['@ACT:strip_from_exports', 'Strip From Exports', 1, 'privacy_restricted', false, 'sealed'],
    ['@ACT:mask_in_shared_views', 'Mask In Shared Views', 1, 'privacy_restricted', false, 'sealed'],
    ['@ACT:audit_access_log', 'Audit Access Log', 1, 'privacy_restricted', true, 'sealed'],
  ]),
];
