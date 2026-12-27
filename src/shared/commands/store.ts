// The run commands: command lines this computer lets its owner's other devices run, such as locking the screen. They sync to
// devices granted Data run, keep a history, export and import as a catalogue, and answer the standard cross-app item calls.

// ── Imports ──────────────────────────────────────────────────────────────────

import { id_of, text } from "@x-tech-laboratories/x-app/api_schemas";
import { define_feature } from "@x-tech-laboratories/x-app/app/define";
import type { Snapshot } from "@x-tech-laboratories/x-app/app/item_history";
import { asc, drizzle_of, eq, synced_tables } from "@x-tech-laboratories/x-app/drizzle";
import { history_item_changes, item_calls, type ItemFields } from "@x-tech-laboratories/x-app/items";
import { in_transaction, type SqlDatabase } from "@x-tech-laboratories/x-app/sql";

import { item_history } from "../history/kinds.ts";
import { link_scheme } from "../links.ts";
import { migrations } from "./migrations/index.ts";
import { commands } from "./schema.ts";

// ── Shapes ───────────────────────────────────────────────────────────────────

export interface Command {
  id: string;
  name: string;
  command: string;
  position: number;
}

export interface CommandDraft {
  // Left out for a new command.
  id?: string;
  name: string;
  command: string;
}

// A new id that every device can make on its own without clashing.
function new_id(): string {
  return crypto.randomUUID();
}

// ── Store ────────────────────────────────────────────────────────────────────

function list_commands(database: SqlDatabase): Command[] {
  return drizzle_of(database).select().from(commands).orderBy(asc(commands.position), asc(commands.name)).all();
}

function get_command(database: SqlDatabase, id: string): Command | null {
  return drizzle_of(database).select().from(commands).where(eq(commands.id, id)).get() ?? null;
}

function save_command(database: SqlDatabase, draft: CommandDraft): string {
  const name = draft.name.trim();
  const command = draft.command.trim();
  if (!name) throw new Error("A command needs a name.");
  if (!command) throw new Error("A command needs a command line.");
  const rows = drizzle_of(database);
  if (draft.id && get_command(database, draft.id)) {
    rows.update(commands).set({ name, command }).where(eq(commands.id, draft.id)).run();
    return draft.id;
  }
  const id = draft.id || new_id();
  const position = list_commands(database).reduce((highest, row) => Math.max(highest, row.position + 1), 0);
  rows.insert(commands).values({ id, name, command, position }).run();
  return id;
}

// ── Items ────────────────────────────────────────────────────────────────────

const command_history = item_history.histories[0]!;
const epoch_iso = new Date(0).toISOString();

function item_of(name: string, command: string): Omit<ItemFields, "id" | "kind" | "changed_at"> {
  return { title: name, snippet: command, status: "", detail: { command } };
}

function snapshot_item(snapshot: Snapshot): Omit<ItemFields, "id" | "kind" | "changed_at"> {
  const row = snapshot["commands"]?.[0];
  return item_of(String(row?.name ?? ""), String(row?.command ?? ""));
}

// When each command last changed, from its newest history version.
function changed_times(database: SqlDatabase): Map<string, string> {
  const rows = database.prepare("SELECT item_id, MAX(changed_at) AS changed_at FROM command_versions GROUP BY item_id").all() as { item_id: string; changed_at: string }[];
  return new Map(rows.map((row) => [row.item_id, row.changed_at]));
}

function command_items(database: SqlDatabase, rows: Command[]): ItemFields[] {
  const times = changed_times(database);
  return rows.map((row) => ({ ...item_of(row.name, row.command), id: row.id, kind: "command", changed_at: times.get(row.id) ?? epoch_iso }));
}

function folded(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase();
}

function match_score(row: Command, phrase: string, words: string[]): number {
  const name = folded(row.name);
  const command = folded(row.command);
  let score = 0;
  for (const word of words) {
    if (name.includes(word)) score += 10;
    else if (command.includes(word)) score += 3;
    else return 0;
  }
  if (name === phrase) score += 100;
  else if (name.startsWith(phrase)) score += 60;
  else if (name.includes(phrase)) score += 40;
  else if (command.includes(phrase)) score += 5;
  return score;
}

function search_commands(database: SqlDatabase, query: string, limit: number): ItemFields[] {
  const phrase = folded(query).replace(/\s+/g, " ").trim();
  const words = [...new Set(phrase.split(" ").filter((word) => word !== ""))];
  if (words.length === 0) return [];
  const scored = list_commands(database)
    .map((row) => ({ row, score: match_score(row, phrase, words) }))
    .filter(({ score }) => score > 0)
    .sort((first, second) => second.score - first.score || first.row.position - second.row.position || first.row.name.localeCompare(second.row.name))
    .slice(0, limit)
    .map(({ row }) => row);
  return command_items(database, scored);
}

function command_item_calls(database: SqlDatabase) {
  return item_calls(
    {
      kinds: [{ kind: "command", label: "Run command" }],
      search: (query, limit) => search_commands(database, query, limit),
      get: (ids) => {
        const wanted = new Set(ids);
        return command_items(database, list_commands(database).filter((row) => wanted.has(row.id)));
      },
      changes: (since, limit) => history_item_changes<Snapshot>([{ kind: "command", history: command_history, item: snapshot_item }], () => database)(since, limit),
    },
    { scheme: link_scheme },
  );
}

type ItemCalls = ReturnType<typeof command_item_calls>["methods"];
type OnDatabase<Methods> = { [Name in keyof Methods]: Methods[Name] extends (...args: infer Args) => infer Result ? (database: SqlDatabase, ...args: Args) => Result : never };

const command_item_methods: OnDatabase<ItemCalls> = {
  list_item_kinds: (database, ...args) => command_item_calls(database).methods.list_item_kinds(...args),
  search_items: (database, ...args) => command_item_calls(database).methods.search_items(...args),
  get_items: (database, ...args) => command_item_calls(database).methods.get_items(...args),
  list_item_changes: (database, ...args) => command_item_calls(database).methods.list_item_changes(...args),
};

const command_item_api = item_calls({ kinds: [], search: () => [], get: () => [], changes: () => [] }, { scheme: link_scheme }).api;

// ── Feature ──────────────────────────────────────────────────────────────────

export const commands_feature = define_feature({
  id: "commands",
  catalogue: { label: "Run commands" },
  migrations: migrations.map((migration) => migration.statements),
  // In the sensitive Data scope run, with their history, so only a device granted run reads or writes command lines.
  tables: synced_tables([commands]).map((table) => ({ ...table, access: { scope: "run" } })),
  methods: {
    list_commands,
    get_command,
    save_command,
    remove_command: (database: SqlDatabase, id: string): void => void drizzle_of(database).delete(commands).where(eq(commands.id, id)).run(),
    // Swaps a command with the one before or after it.
    move_command: (database: SqlDatabase, id: string, step: number): void => {
      const all = list_commands(database);
      const index = all.findIndex((command) => command.id === id);
      const other = all[index + Math.sign(step)];
      if (index < 0 || !other) return;
      in_transaction(database, () => {
        all.splice(index, 1);
        all.splice(index + Math.sign(step), 0, get_command(database, id)!);
        all.forEach((command, position) => drizzle_of(database).update(commands).set({ position }).where(eq(commands.id, command.id)).run());
      });
    },
    ...command_item_methods,
  },
  api: {
    list_commands: { description: "The run commands this computer offers its owner's other devices, in their order: each its id, name, command line and position.", params: [] },
    get_command: { description: "One run command by its id, or null.", params: [{ name: "id", schema: id_of("command") }] },
    save_command: {
      description: "Adds a run command, or changes one when its id is given. The owner's other devices, where allowed, can run it on the computer the daemon runs on, as its user. Answers the command's id.",
      params: [
        {
          name: "command",
          schema: {
            type: "object",
            properties: { id: text("The command's id, to change it; left out for a new one."), name: text("What devices show, such as Lock screen."), command: text("The command line, run by sh, such as loginctl lock-session.") },
            required: ["name", "command"],
          },
        },
      ],
    },
    remove_command: { description: "Removes a run command; History can bring it back.", params: [{ name: "id", schema: id_of("command") }], destructive: true },
    move_command: { description: "Moves a run command one place earlier (-1) or later (1).", params: [{ name: "id", schema: id_of("command") }, { name: "step", schema: { type: "integer", enum: [-1, 1] } }] },
    ...command_item_api,
  },
});
