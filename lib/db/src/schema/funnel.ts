import { boolean, doublePrecision, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// Funnel Test 1 event store. No PII: arm, event, timestamp, anonymous // pragma: allowlist secret
// visitor id, UTM fields, and the QA flag only.
export const funnelEventsTable = pgTable("funnel_events", {
  id: serial("id").primaryKey(),
  testId: text("test_id").notNull(), // pragma: allowlist secret
  arm: text("arm").notNull(),
  event: text("event").notNull(),
  visitorId: text("visitor_id").notNull(),
  qa: boolean("qa").notNull().default(false),
  utmSource: text("utm_source"),
  utmMedium: text("utm_medium"),
  utmCampaign: text("utm_campaign"),
  utmContent: text("utm_content"),
  utmTerm: text("utm_term"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Sandbox lead records. Kept off the scoreboard. UTMs are copied from
// the visit so a recorded lead can be checked without reading HubSpot.
export const funnelLeadsTable = pgTable("funnel_leads", {
  id: serial("id").primaryKey(),
  testId: text("test_id").notNull(), // pragma: allowlist secret
  visitorId: text("visitor_id").notNull(),
  arm: text("arm").notNull(),
  qa: boolean("qa").notNull().default(false),
  fullName: text("full_name").notNull(),
  zip: text("zip").notNull(),
  email: text("email").notNull(),
  mobile: text("mobile").notNull(),
  utmSource: text("utm_source"),
  utmMedium: text("utm_medium"),
  utmCampaign: text("utm_campaign"),
  utmContent: text("utm_content"),
  utmTerm: text("utm_term"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const funnelSpendTable = pgTable("funnel_spend", {
  arm: text("arm").primaryKey(),
  amount: doublePrecision("amount"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
