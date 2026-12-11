import { pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const jobRuns = pgTable(
  "job_runs",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    windowKey: text("window_key").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    status: text("status").notNull(),
  },
  (table) => [uniqueIndex("job_runs_name_window_key_uq").on(table.name, table.windowKey)],
);

export type JobRun = typeof jobRuns.$inferSelect;
