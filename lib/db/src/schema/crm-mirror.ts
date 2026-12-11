import { jsonb, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

const mirrorColumns = {
  id: serial("id").primaryKey(),
  hubspotId: text("hubspot_id").notNull(),
  portalId: text("portal_id").notNull(),
  properties: jsonb("properties").notNull(),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
};

export const crmMirrorContacts = pgTable(
  "crm_mirror_contacts",
  { ...mirrorColumns },
  (table) => [
    uniqueIndex("crm_mirror_contacts_portal_hubspot_uq").on(table.portalId, table.hubspotId),
  ],
);

export const crmMirrorDeals = pgTable(
  "crm_mirror_deals",
  {
    id: serial("id").primaryKey(),
    hubspotId: text("hubspot_id").notNull(),
    portalId: text("portal_id").notNull(),
    properties: jsonb("properties").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("crm_mirror_deals_portal_hubspot_uq").on(table.portalId, table.hubspotId),
  ],
);

export type CrmMirrorContact = typeof crmMirrorContacts.$inferSelect;
export type CrmMirrorDeal = typeof crmMirrorDeals.$inferSelect;
