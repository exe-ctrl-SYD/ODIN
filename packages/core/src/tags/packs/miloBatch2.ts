// @target: /packages/core/src/tags/packs/miloBatch2.ts [new file] | @lang: typescript | @theory: Modular Behavior-Tree Tag Pack
// @intent: Wave 2 opt-in Milo Batch 2 pack — 38 life, learning, agent-ops, and energy tags with fail-closed ActionSafetyMeta.

import type { ActionPrivacyBoundary, ActionRiskTier, TagActionSpec, TagBehaviorBundle } from '../tagActionBehaviors';

const PACK_ID = 'miloBatch2' as const;

type CompactAction = [
  id: string,
  label: string,
  cost: number,
  risk: ActionRiskTier,
  confirm: boolean,
  privacy?: ActionPrivacyBoundary,
];

function mkBundle(tag: string, category: string, summary: string, defs: readonly CompactAction[]): TagBehaviorBundle {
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
      packId: PACK_ID,
    },
  }));
  const first = actions[0];
  return {
    tag,
    domain: category,
    summary,
    packId: PACK_ID,
    wave: 2,
    actions,
    tree: {
      kind: 'action',
      id: `${tag.slice(1)}_root`,
      actionId: first.actionId,
      label: first.label,
    },
  };
}

/** 38 zero-overlap Wave 2 opt-in tags (Life, Learning, Agents & Energy). */
export const MILO_BATCH_2_BUNDLES: readonly TagBehaviorBundle[] = [
  // Learning & Research (5)
  mkBundle('#flash_drill', 'learning', 'Fact, skill, or concept ready for spaced-repetition recall.', [
    ['@ACT:generate_recall_prompt', 'Generate Recall Prompt', 1, 'read_only', false],
    ['@ACT:schedule_next_review', 'Schedule Next Review', 1, 'stage_proposal', false],
    ['@ACT:log_recall_score', 'Log Recall Score', 1, 'stage_proposal', false],
  ]),
  mkBundle('#source_dive', 'learning', 'Article, paper, book, or video queued for active reading.', [
    ['@ACT:extract_key_claims', 'Extract Key Claims', 1, 'read_only', false],
    ['@ACT:link_to_open_questions', 'Link To Open Questions', 1, 'stage_proposal', false],
    ['@ACT:cite_source_metadata', 'Cite Source Metadata', 1, 'read_only', false],
  ]),
  mkBundle('#teach_back', 'learning', 'Topic tested by explaining it plainly.', [
    ['@ACT:prompt_plain_explanation', 'Prompt Plain Explanation', 1, 'read_only', false],
    ['@ACT:flag_jargon_gaps', 'Flag Jargon Gaps', 1, 'read_only', false],
    ['@ACT:compare_to_reference', 'Compare To Reference', 1, 'read_only', false],
  ]),
  mkBundle('#lab_bench', 'learning', 'Hands-on practice drill or sandbox trial.', [
    ['@ACT:spin_up_sandbox', 'Spin Up Sandbox', 2, 'confirm_required', true],
    ['@ACT:log_trial_outcome', 'Log Trial Outcome', 1, 'stage_proposal', false],
    ['@ACT:capture_working_snippet', 'Capture Working Snippet', 1, 'stage_proposal', false],
  ]),
  mkBundle('#rabbit_hole', 'learning', 'Curiosity detour capped so it does not hijack the day.', [
    ['@ACT:set_20m_cap_timer', 'Set 20m Cap Timer', 1, 'stage_proposal', false],
    ['@ACT:bookmark_stopping_point', 'Bookmark Stopping Point', 1, 'stage_proposal', false],
    ['@ACT:demote_to_weekend_queue', 'Demote To Weekend Queue', 1, 'stage_proposal', false],
  ]),
  // Health, Training & Recovery (5)
  mkBundle('#progressive_load', 'health_training', 'Strength or skill session tracking load and RPE.', [
    ['@ACT:log_sets_and_rpe', 'Log Sets And RPE', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:compare_last_session', 'Compare Last Session', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:suggest_next_increment', 'Suggest Next Increment', 1, 'privacy_restricted', false, 'private'],
  ]),
  mkBundle('#deload_recover', 'health_training', 'Active recovery, mobility, or reduced-volume day.', [
    ['@ACT:cap_session_intensity', 'Cap Session Intensity', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:queue_mobility_routine', 'Queue Mobility Routine', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:check_sleep_debt', 'Check Sleep Debt', 1, 'privacy_restricted', false, 'private'],
  ]),
  mkBundle('#somatic_check', 'health_training', 'Body-awareness, breathwork, or regulation check-in.', [
    ['@ACT:prompt_body_scan', 'Prompt Body Scan', 1, 'privacy_restricted', false, 'sealed'],
    ['@ACT:log_tension_and_state', 'Log Tension And State', 1, 'privacy_restricted', false, 'sealed'],
    ['@ACT:suggest_downshift_drill', 'Suggest Downshift Drill', 1, 'privacy_restricted', false, 'sealed'],
  ]),
  mkBundle('#sleep_winddown', 'health_training', 'Evening cutoff ritual protecting sleep consolidation.', [
    ['@ACT:silence_nonurgent_pings', 'Silence Nonurgent Pings', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:park_open_mental_loops', 'Park Open Mental Loops', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:log_bedtime_anchor', 'Log Bedtime Anchor', 1, 'privacy_restricted', false, 'private'],
  ]),
  mkBundle('#habit_streak', 'health_training', 'Daily or weekly behavioral anchor tracked for consistency.', [
    ['@ACT:check_in_today', 'Check In Today', 1, 'stage_proposal', false],
    ['@ACT:show_streak_and_miss_pattern', 'Show Streak And Miss Pattern', 1, 'read_only', false],
    ['@ACT:shrink_to_2m_floor', 'Shrink To 2m Floor', 1, 'stage_proposal', false],
  ]),
  // Finance & Budgeting (5)
  mkBundle('#price_watch', 'finance', 'Item to buy only below target price or restock.', [
    ['@ACT:check_current_price', 'Check Current Price', 1, 'read_only', false],
    ['@ACT:compare_price_history', 'Compare Price History', 1, 'read_only', false],
    ['@ACT:alert_below_target', 'Alert Below Target', 1, 'confirm_required', true],
  ]),
  mkBundle('#expense_audit', 'finance', 'Charge or receipt sweep checking for leaks or write-offs.', [
    ['@ACT:categorize_receipt', 'Categorize Receipt', 1, 'privacy_restricted', false, 'sealed'],
    ['@ACT:flag_duplicate_or_spike', 'Flag Duplicate Or Spike', 1, 'privacy_restricted', false, 'sealed'],
    ['@ACT:tag_tax_deductible', 'Tag Tax Deductible', 1, 'privacy_restricted', true, 'sealed'],
  ]),
  mkBundle('#budget_cap', 'finance', 'Spending envelope with a hard monthly or project ceiling.', [
    ['@ACT:sum_spend_to_date', 'Sum Spend To Date', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:calculate_remaining_headroom', 'Calculate Remaining Headroom', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:warn_at_80_percent', 'Warn At 80 Percent', 1, 'privacy_restricted', false, 'private'],
  ]),
  mkBundle('#return_window', 'finance', 'Purchased item with a ticking return or warranty clock.', [
    ['@ACT:extract_return_deadline', 'Extract Return Deadline', 1, 'read_only', false],
    ['@ACT:surface_order_and_receipt', 'Surface Order And Receipt', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:start_return_checklist', 'Start Return Checklist', 1, 'confirm_required', true],
  ]),
  mkBundle('#negotiate_rate', 'finance', 'Bill, quote, or offer where asking for better terms pays off.', [
    ['@ACT:pull_competitor_comps', 'Pull Competitor Comps', 1, 'read_only', false],
    ['@ACT:draft_counter_script', 'Draft Counter Script', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:log_final_terms', 'Log Final Terms', 1, 'privacy_restricted', true, 'private'],
  ]),
  // Travel & Logistics (5)
  mkBundle('#pack_list', 'travel_logistics', 'Trip or event gear checklist.', [
    ['@ACT:check_destination_weather', 'Check Destination Weather', 1, 'read_only', false],
    ['@ACT:load_trip_template', 'Load Trip Template', 1, 'stage_proposal', false],
    ['@ACT:verify_essentials_packed', 'Verify Essentials Packed', 1, 'read_only', false],
  ]),
  mkBundle('#transit_leg', 'travel_logistics', 'Flight, train, rental, or transfer with live timing.', [
    ['@ACT:extract_booking_ref', 'Extract Booking Ref', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:set_checkin_reminder', 'Set Checkin Reminder', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:calculate_leave_by_time', 'Calculate Leave By Time', 1, 'privacy_restricted', false, 'private'],
  ]),
  mkBundle('#lodging_hold', 'travel_logistics', 'Hotel or rental stay tracking cancel cutoffs.', [
    ['@ACT:pin_free_cancel_cutoff', 'Pin Free Cancel Cutoff', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:save_checkin_instructions', 'Save Checkin Instructions', 1, 'privacy_restricted', false, 'sealed'],
    ['@ACT:compare_better_rate', 'Compare Better Rate', 1, 'read_only', false],
  ]),
  mkBundle('#local_pin', 'travel_logistics', 'Saved venue or neighborhood recommendation.', [
    ['@ACT:verify_open_hours', 'Verify Open Hours', 1, 'read_only', false],
    ['@ACT:cluster_by_neighborhood', 'Cluster By Neighborhood', 1, 'read_only', false],
    ['@ACT:check_reservation_need', 'Check Reservation Need', 1, 'confirm_required', true],
  ]),
  mkBundle('#package_track', 'travel_logistics', 'Inbound or outbound parcel tracked until delivered.', [
    ['@ACT:poll_carrier_status', 'Poll Carrier Status', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:alert_on_exception', 'Alert On Exception', 1, 'stage_proposal', false],
    ['@ACT:close_on_delivery_proof', 'Close On Delivery Proof', 1, 'stage_proposal', false],
  ]),
  // Social & Events (4)
  mkBundle('#gift_radar', 'social_events', 'Gift clues, sizes, or wish-list hints for someone.', [
    ['@ACT:link_to_person_and_date', 'Link To Person And Date', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:surface_14_days_prior', 'Surface 14 Days Prior', 1, 'read_only', false],
    ['@ACT:shortlist_3_options', 'Shortlist 3 Options', 1, 'read_only', false],
  ]),
  mkBundle('#host_prep', 'social_events', 'Gathering you are hosting with headcount and prep timeline.', [
    ['@ACT:track_rsvps_and_dietary', 'Track RSVPs And Dietary', 1, 'privacy_restricted', false, 'private'],
    ['@ACT:build_prep_timeline', 'Build Prep Timeline', 1, 'read_only', false],
    ['@ACT:generate_grocery_list', 'Generate Grocery List', 1, 'stage_proposal', false],
  ]),
  mkBundle('#keep_warm', 'social_events', 'Important contact due for a casual catch-up.', [
    ['@ACT:pull_last_conversation_hook', 'Pull Last Conversation Hook', 1, 'read_only', false],
    ['@ACT:suggest_checkin_window', 'Suggest Checkin Window', 1, 'read_only', false],
    ['@ACT:draft_casual_ping', 'Draft Casual Ping', 1, 'confirm_required', true],
  ]),
  mkBundle('#event_rsvp', 'social_events', 'Invite or event needing a yes/no and calendar slot.', [
    ['@ACT:check_calendar_conflicts', 'Check Calendar Conflicts', 1, 'read_only', false],
    ['@ACT:surface_rsvp_deadline', 'Surface RSVP Deadline', 1, 'read_only', false],
    ['@ACT:book_ticket_or_decline', 'Book Ticket Or Decline', 2, 'confirm_required', true],
  ]),
  // Agent / AI Ops (5)
  mkBundle('#routine_watch', 'agent_ops', 'Recurring monitor or scheduled prompt running unattended.', [
    ['@ACT:inspect_last_run_log', 'Inspect Last Run Log', 1, 'read_only', false],
    ['@ACT:pause_on_repeated_error', 'Pause On Repeated Error', 1, 'confirm_required', true],
    ['@ACT:audit_cost_and_noise', 'Audit Cost And Noise', 1, 'read_only', false],
  ]),
  mkBundle('#prompt_forge', 'agent_ops', 'Reusable prompt, skill, or system instruction under versioning.', [
    ['@ACT:run_eval_cases', 'Run Eval Cases', 1, 'read_only', false],
    ['@ACT:diff_against_prev_version', 'Diff Against Prev Version', 1, 'read_only', false],
    ['@ACT:promote_to_skill', 'Promote To Skill', 2, 'confirm_required', true],
  ]),
  mkBundle('#agent_relay', 'agent_ops', 'Multi-agent handoff or parallel fan-out needing one merged reply.', [
    ['@ACT:check_pending_replies', 'Check Pending Replies', 1, 'read_only', false],
    ['@ACT:merge_and_dedupe_outputs', 'Merge And Dedupe Outputs', 1, 'stage_proposal', false],
    ['@ACT:flag_conflicting_claims', 'Flag Conflicting Claims', 1, 'read_only', false],
  ]),
  mkBundle('#verify_claim', 'agent_ops', 'AI- or web-sourced claim that must be grounded before use.', [
    ['@ACT:fetch_primary_source', 'Fetch Primary Source', 1, 'read_only', false],
    ['@ACT:check_link_alive', 'Check Link Alive', 1, 'read_only', false],
    ['@ACT:mark_verified_or_drop', 'Mark Verified Or Drop', 1, 'read_only', false],
  ]),
  mkBundle('#human_gate', 'agent_ops', 'Automated flow paused awaiting explicit human sign-off.', [
    ['@ACT:summarize_exact_decision', 'Summarize Exact Decision', 1, 'read_only', false],
    ['@ACT:present_approve_or_reject', 'Present Approve Or Reject', 1, 'confirm_required', true],
    ['@ACT:log_approval_receipt', 'Log Approval Receipt', 1, 'stage_proposal', false],
  ]),
  // Content & Publishing (4)
  mkBundle('#hook_vault', 'content_publishing', 'Punchy opening line, metaphor, title, or angle banked for later.', [
    ['@ACT:tag_audience_and_format', 'Tag Audience And Format', 1, 'stage_proposal', false],
    ['@ACT:pair_with_draft_card', 'Pair With Draft Card', 1, 'stage_proposal', false],
    ['@ACT:test_3_variants', 'Test 3 Variants', 1, 'read_only', false],
  ]),
  mkBundle('#publish_queue', 'content_publishing', 'Finished content ready to stage for publishing.', [
    ['@ACT:format_for_platform', 'Format For Platform', 1, 'stage_proposal', false],
    ['@ACT:verify_links_and_media', 'Verify Links And Media', 1, 'read_only', false],
    ['@ACT:stage_publish_draft', 'Stage Publish Draft', 2, 'confirm_required', true],
  ]),
  mkBundle('#repurpose_cut', 'content_publishing', 'Long-form piece ready to slice into derivative notes.', [
    ['@ACT:extract_3_standalone_takes', 'Extract 3 Standalone Takes', 1, 'read_only', false],
    ['@ACT:link_back_to_source_piece', 'Link Back To Source Piece', 1, 'stage_proposal', false],
    ['@ACT:queue_derivative_drafts', 'Queue Derivative Drafts', 1, 'confirm_required', true],
  ]),
  mkBundle('#asset_needed', 'content_publishing', 'Draft blocked by a missing visual, diagram, or audio clip.', [
    ['@ACT:specify_asset_dimensions', 'Specify Asset Dimensions', 1, 'read_only', false],
    ['@ACT:attach_reference_style', 'Attach Reference Style', 1, 'stage_proposal', false],
    ['@ACT:mark_ready_on_upload', 'Mark Ready On Upload', 1, 'stage_proposal', false],
  ]),
  // Emergency & Energy (5)
  mkBundle('#low_battery', 'emergency_energy', 'Low-energy-friendly task safe when tired or depleted.', [
    ['@ACT:filter_for_low_cognitive_load', 'Filter For Low Cognitive Load', 1, 'read_only', false],
    ['@ACT:defer_high_stakes_items', 'Defer High Stakes Items', 1, 'stage_proposal', false],
    ['@ACT:suggest_single_easy_win', 'Suggest Single Easy Win', 1, 'read_only', false],
  ]),
  mkBundle('#hyperfocus_lock', 'emergency_energy', 'Active flow state protected from non-critical drift.', [
    ['@ACT:hold_noncritical_alerts', 'Hold Noncritical Alerts', 1, 'stage_proposal', false],
    ['@ACT:capture_stray_thoughts_silently', 'Capture Stray Thoughts Silently', 1, 'stage_proposal', false],
    ['@ACT:set_hydration_nudge', 'Set Hydration Nudge', 1, 'stage_proposal', false],
  ]),
  mkBundle('#unstuck_jam', 'emergency_energy', 'Task snoozed or reopened repeatedly without progress.', [
    ['@ACT:shrink_to_first_ugly_step', 'Shrink To First Ugly Step', 1, 'read_only', false],
    ['@ACT:surface_hidden_blocker', 'Surface Hidden Blocker', 1, 'read_only', false],
    ['@ACT:offer_perspective_reframe', 'Offer Perspective Reframe', 1, 'read_only', false],
  ]),
  mkBundle('#fire_drill', 'emergency_energy', 'Live outage, lost device, or urgent incident triage.', [
    ['@ACT:freeze_nonessential_queue', 'Freeze Nonessential Queue', 1, 'confirm_required', true],
    ['@ACT:open_step_by_step_runbook', 'Open Step By Step Runbook', 1, 'read_only', false],
    ['@ACT:log_incident_timeline', 'Log Incident Timeline', 1, 'stage_proposal', false],
  ]),
  mkBundle('#clean_slate', 'emergency_energy', 'Post-chaos reset ritual to clear backlog and pick top 3.', [
    ['@ACT:sweep_overdue_into_triage', 'Sweep Overdue Into Triage', 1, 'confirm_required', true],
    ['@ACT:archive_completed_cards', 'Archive Completed Cards', 2, 'confirm_required', true],
    ['@ACT:pick_top_3_for_tomorrow', 'Pick Top 3 For Tomorrow', 1, 'read_only', false],
  ]),
];
