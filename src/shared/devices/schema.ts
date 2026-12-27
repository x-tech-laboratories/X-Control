// The tables an older X-Control kept its paired devices in, unused now, from which drizzle-kit wrote their released
// migrations. They never synced.

// ── Imports ──────────────────────────────────────────────────────────────────

import { primaryKey, sqliteTable, text } from "@x-tech-laboratories/x-app/drizzle";

// ── Tables ───────────────────────────────────────────────────────────────────

export const paired_devices = sqliteTable("paired_devices", {
  id: text().primaryKey(),
  name: text().notNull(),
  type: text().notNull(),
  // The PEM certificate it showed when it was paired, which it must show again.
  certificate: text().notNull(),
  paired_at: text().notNull(),
  last_address: text(),
  last_seen: text(),
});

// What a plugin knows of a paired device and keeps while it is away, such as a phone's contacts and messages, as JSON.
export const device_states = sqliteTable(
  "device_states",
  {
    device_id: text().notNull(),
    plugin_id: text().notNull(),
    state: text().notNull(),
    updated_at: text().notNull(),
  },
  (table) => [primaryKey({ columns: [table.device_id, table.plugin_id] })],
);
