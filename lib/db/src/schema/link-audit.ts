import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const linkAudit = pgTable("link_audit", {
  id: serial("id").primaryKey(),
  tokenIdHash: text("token_id_hash").notNull(),
  kind: text("kind").notNull(),
  recordRef: text("record_ref").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

export type LinkAudit = typeof linkAudit.$inferSelect;
