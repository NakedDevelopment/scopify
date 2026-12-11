import { pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: serial("id").primaryKey(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    status: text("status").notNull(),
  },
  (table) => [uniqueIndex("webhook_events_event_id_uq").on(table.eventId)],
);

export type WebhookEvent = typeof webhookEvents.$inferSelect;
