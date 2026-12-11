import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  recordRef: text("record_ref").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull(),
});

export type AuditLog = typeof auditLog.$inferSelect;
