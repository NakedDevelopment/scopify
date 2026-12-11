# HubSpot field parity

Generated: 2026-12-11T02:59:34.205Z

Compared with the sandbox catalog fixture in `lib/scopify-runtime/sandbox-catalog.cjs`, plus the standard HubSpot properties this code reads and writes.

skipped: no sandbox token

Matched properties are in the field map and in the compared schema. Missing properties are in the map only. Extra properties are in the compared schema only.

## contacts

### Matched (34)

- city
- company
- createdate
- email
- firstname
- hs_lastmodifieddate
- hs_lead_status
- hs_object_id
- lastname
- lifecyclestage
- phone
- scopify_account_status
- scopify_beta_tester
- scopify_contact_type
- scopify_day
- scopify_min_budget
- scopify_os_password
- scopify_pause_nudged_at
- scopify_paused
- scopify_paused_at
- scopify_portfolio_images
- scopify_profile_complete
- scopify_project_types
- scopify_properties
- scopify_scheduling_url
- scopify_service_prefixes
- scopify_service_zips
- scopify_slot_times
- scopify_specializations
- scopify_takes_refinish_only
- scopify_white_label_domain
- state
- website
- zip

### Missing (19)

- architect_fee_rate
- architect_renewal_months
- architect_terms_confirmed_at
- scopify_billing_cycle_start
- scopify_billing_next_close
- scopify_billing_plan
- scopify_billing_status
- scopify_cancelled_at
- scopify_caption_hero
- scopify_caption_p1
- scopify_caption_p2
- scopify_caption_p3
- scopify_card_label
- scopify_free_consultations
- scopify_hero_image
- scopify_onsite_day
- scopify_onsite_slot_times
- scopify_payment_method_id
- scopify_stripe_customer_id

### Extra (0)

- (none)

## deals

### Matched (69)

- architect_fee_total_snapshot
- createdate
- dealname
- dealstage
- homeowner_city
- homeowner_state
- hs_lastmodifieddate
- hs_object_id
- pipeline
- qpo_accepted_at
- qpo_architect_joined_at
- qpo_architect_rank
- qpo_archive_reason
- qpo_archived
- qpo_archived_at
- qpo_close_reason
- qpo_consult_outcome
- qpo_consultation_stage
- qpo_counted_at
- qpo_discovery_held_at
- qpo_draft_comments
- qpo_fee_rate
- qpo_final_issued_at
- qpo_form_data
- qpo_generation_count
- qpo_goal_tags
- qpo_hold_status
- qpo_homeowner_address
- qpo_homeowner_email
- qpo_homeowner_joined_at
- qpo_homeowner_light
- qpo_homeowner_name
- qpo_homeowner_phone
- qpo_homeowner_signed_at
- qpo_homeowner_zip
- qpo_host_architect_id
- qpo_id_requested
- qpo_line_items
- qpo_locked_at
- qpo_low_end_cost
- qpo_low_end_cost_snapshot
- qpo_matched_architect
- qpo_onsite_required
- qpo_project_goals
- qpo_property_info
- qpo_purchased_at
- qpo_reschedule_count
- qpo_revision_rounds
- qpo_room_name
- qpo_room_url
- qpo_routing_expires_at
- qpo_sched_not_now_at
- qpo_sched_week_offset
- qpo_scheduling_expired_at
- qpo_scope_summary
- qpo_scope_updated
- qpo_second_chance
- qpo_second_chance_declined
- qpo_sent_count
- qpo_slot_end_at
- qpo_slot_start_at
- qpo_source_deal_id
- qpo_stage_expires_at
- qpo_status
- qpo_terms_acknowledged_at
- qpo_total_cost
- qpo_trashed_by_architect
- qpo_version_sent
- qpo_workflow_stage

### Missing (86)

- architect_additional_terms
- architect_billing_credit
- architect_credentials
- architect_fee_rate
- architect_fee_total
- architect_general_conditions
- architect_release_count_cycle
- architect_renewal_months
- architect_retainer_1
- architect_retainer_1_snapshot
- architect_retainer_2
- architect_retainer_2_snapshot
- architect_retainer_3
- architect_retainer_3_snapshot
- architect_retainer_4
- architect_retainer_4_snapshot
- architect_services_excluded
- architect_services_included
- architect_services_key_terms
- architect_services_separate
- architect_terms_confirmed_at
- architect_title
- qpo_architect_arrived_at
- qpo_architect_comments
- qpo_architect_firm
- qpo_architect_light_decision
- qpo_architect_name
- qpo_architect_room_link
- qpo_architect_signed_at
- qpo_billed_invoice_id
- qpo_blocked_at
- qpo_blocked_pinged_at
- qpo_blocked_reason
- qpo_card_chase_24h_sent_at
- qpo_card_chase_4h_sent_at
- qpo_comments_dispositioned_at
- qpo_consult_date
- qpo_consult_time
- qpo_consult_type
- qpo_contract_snapshot
- qpo_cosigner_name
- qpo_draft_architect_nudged_at
- qpo_draft_dirty
- qpo_draft_homeowner_nudged_at
- qpo_escalated_at
- qpo_hiring_reasons
- qpo_hold_amount
- qpo_hold_authorized_at
- qpo_hold_capture_before
- qpo_hold_customer_id
- qpo_hold_payment_intent_id
- qpo_hold_payment_method_id
- qpo_hold_resolved_at
- qpo_hold_setup_intent_id
- qpo_homeowner_answered_at
- qpo_homeowner_arrived_at
- qpo_homeowner_light_reminded_at
- qpo_homeowner_note
- qpo_homeowner_reason
- qpo_idle_1_sent_at
- qpo_idle_2_sent_at
- qpo_idle_expired_at
- qpo_idle_expiry_sent_at
- qpo_name_before_correction
- qpo_onsite_completed_at
- qpo_onsite_held_at
- qpo_onsite_reminder_2d_sent_at
- qpo_onsite_reminder_90m_sent_at
- qpo_onsite_reminder_eve_sent_at
- qpo_onsite_slot_start_at
- qpo_payment_url
- qpo_reminder_15m_sent_at
- qpo_reminder_24h_sent_at
- qpo_sched_anchor_at
- qpo_sched_card_form_at
- qpo_sched_card_submitted_at
- qpo_sched_more_days_at
- qpo_sched_slot_picked_at
- qpo_sched_view_count
- qpo_sched_viewed_at
- qpo_scheduling_halfway_sent_at
- qpo_scheduling_reminder_sent_at
- qpo_signature_nudged_at
- qpo_signed_at
- qpo_stage_entered_at
- qpo_window_started_at

### Extra (0)

- (none)
