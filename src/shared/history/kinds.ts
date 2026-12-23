// The kinds of item X-Control keeps versions of, through X-App's item history: the run commands.

// ── Imports ──────────────────────────────────────────────────────────────────

import { item_history_feature, type ItemKind, type Snapshot } from "@x-tech-laboratories/x-app/app/item_history";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

// ── Kinds ────────────────────────────────────────────────────────────────────

const first = (snapshot: Snapshot, table: string) => snapshot[table]?.[0];

export const item_kinds: ItemKind[] = [
  {
    kind: "command",
    label: "Run command",
    item_table: "commands",
    levels: [{ table: "commands", column: "id" }],
    watches: [{ table: "commands", item_columns: ["id"] }],
    name_of: (snapshot) => String(first(snapshot, "commands")?.name ?? "Run command"),
    summary: (snapshot) => String(first(snapshot, "commands")?.command ?? ""),
    // An older X-Control kept them in command_versions, which this goes on with.
    history_name: "command",
  },
];

export const item_history = item_history_feature(item_kinds, { item_id_description: "The run command's id, as list_commands gives it." });

// ── Older versions ───────────────────────────────────────────────────────────

// An older X-Control kept each version as the command's own row; the item history keeps the item's rows by table.
export function wrap_older_versions(database: SqlDatabase): void {
  const has_versions = database.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'command_versions'").get();
  if (!has_versions) return;
  database.exec("UPDATE command_versions SET snapshot = json_object('commands', json_array(json(snapshot))) WHERE json_type(snapshot, '$.commands') IS NULL");
}
