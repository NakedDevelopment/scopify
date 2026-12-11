CREATE TABLE "crm_mirror_contacts" (
	"id" serial PRIMARY KEY NOT NULL,
	"hubspot_id" text NOT NULL,
	"portal_id" text NOT NULL,
	"properties" jsonb NOT NULL,
	"synced_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "crm_mirror_deals" (
	"id" serial PRIMARY KEY NOT NULL,
	"hubspot_id" text NOT NULL,
	"portal_id" text NOT NULL,
	"properties" jsonb NOT NULL,
	"synced_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "link_audit" (
	"id" serial PRIMARY KEY NOT NULL,
	"token_id_hash" text NOT NULL,
	"kind" text NOT NULL,
	"record_ref" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"event_id" text NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"record_ref" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"window_key" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"status" text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "crm_mirror_contacts_portal_hubspot_uq" ON "crm_mirror_contacts" USING btree ("portal_id","hubspot_id");--> statement-breakpoint
CREATE UNIQUE INDEX "crm_mirror_deals_portal_hubspot_uq" ON "crm_mirror_deals" USING btree ("portal_id","hubspot_id");--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_events_event_id_uq" ON "webhook_events" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "job_runs_name_window_key_uq" ON "job_runs" USING btree ("name","window_key");