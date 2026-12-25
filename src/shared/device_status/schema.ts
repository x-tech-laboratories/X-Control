// The table of what each X-Control device says about itself, from which drizzle-kit writes the migration and the
// store reads its row types. It syncs: each row is about one device, written by that device alone.

// ── Imports ──────────────────────────────────────────────────────────────────

import { integer, primaryKey, sqliteTable, text } from "@x-tech-laboratories/x-app/drizzle";

// ── Tables ───────────────────────────────────────────────────────────────────

// One value a plugin reports about the device it runs on, such as the battery's charge, in a Data scope such as status.
export const device_status = sqliteTable(
  "device_status",
  {
    // The X-App device id of the device the row is about, which is the device that wrote it.
    device: text().notNull(),
    plugin: text().notNull(),
    key: text().notNull(),
    // The Data scope the row is in for every other device, such as status; empty for the ordinary part.
    scope: text().notNull().default(""),
    // The value as JSON.
    value: text().notNull(),
    // When the value last changed, in milliseconds.
    changed_at: integer().notNull(),
  },
  (table) => [primaryKey({ columns: [table.device, table.plugin, table.key] })],
);
