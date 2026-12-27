import { DatabaseSync } from "node:sqlite";

import { describe, expect, test } from "vitest";

import { app, type ControlStoreMethods } from "../src/app.ts";

function fresh(): { database: DatabaseSync; store: ControlStoreMethods; changes: string[] } {
  const database = new DatabaseSync(":memory:");
  app.open_store(database);
  const changes: string[] = [];
  return { database, store: (app.bind_methods(() => database, () => void changes.push("changed")) as unknown as ControlStoreMethods), changes };
}

describe("the run commands", () => {
  test("are added, changed, ordered and removed, each write announced", () => {
    const { store, changes } = fresh();
    const lock = store.save_command({ name: "Lock", command: "loginctl lock-session" });
    const sleep = store.save_command({ name: "Sleep", command: "systemctl suspend" });
    store.save_command({ id: lock, name: "Lock screen", command: "loginctl lock-session" });
    store.move_command(sleep, -1);
    expect(store.list_commands().map((command) => command.name)).toEqual(["Sleep", "Lock screen"]);
    store.remove_command(sleep);
    expect(store.list_commands().map((command) => command.id)).toEqual([lock]);
    expect(changes).toHaveLength(5);
  });

  test("need a name and a command line", () => {
    const { store } = fresh();
    expect(() => store.save_command({ name: " ", command: "true" })).toThrow("name");
    expect(() => store.save_command({ name: "Nothing", command: "" })).toThrow("command line");
  });

  test("keep a history that brings back a removed command", () => {
    const { store } = fresh();
    const id = store.save_command({ name: "Lock", command: "loginctl lock-session" });
    store.remove_command(id);
    const deleted = store.list_recent_changes(10).find((change) => change.change === "deleted");
    expect(deleted).toMatchObject({ kind: "command", item_name: "Lock", summary: "loginctl lock-session" });
    store.restore_item_version("command", deleted!.id);
    expect(store.get_command(id)?.name).toBe("Lock");
  });
});

describe("importing and exporting run commands", () => {
  test("lists the commands catalogue and round-trips through JSON and CSV", async () => {
    const { store } = fresh();
    const formats = await store.list_transfer_formats();
    expect(formats).toEqual([
      expect.objectContaining({
        catalogue: "commands",
        label: "Run commands",
        tables: ["commands"],
      }),
    ]);

    store.save_command({ name: "Lock", command: "loginctl lock-session" });
    store.save_command({ name: "Say, hi", command: 'echo "hi"' });
    for (const format of ["json", "csv"] as const) {
      const target = fresh();
      const exported = await store.export_catalogue("commands", format);
      const report = await target.store.import_catalogue("commands", format, exported, "mine");
      expect(report.added).toBe(2);
      expect(target.store.list_commands().map(({ name, command }) => ({ name, command }))).toEqual(store.list_commands().map(({ name, command }) => ({ name, command })));
    }
  });

  test("shows what differs and lets the user pick which copy wins", async () => {
    const { store } = fresh();
    const id = store.save_command({ name: "Lock", command: "loginctl lock-session" });
    const file = await store.export_catalogue("commands", "json");
    store.save_command({ id, name: "Lock", command: "xdg-screensaver lock" });

    const preview = await store.get_import_preview("commands", "json", file);
    expect(preview.differing).toHaveLength(1);
    expect(preview.added).toBe(0);
    expect(await store.import_catalogue("commands", "json", file, "mine")).toEqual({ added: 0, updated: 0, unchanged: 0, kept: 1 });
    expect(store.get_command(id)?.command).toBe("xdg-screensaver lock");
    expect(await store.import_catalogue("commands", "json", file, "theirs")).toEqual({ added: 0, updated: 1, unchanged: 0, kept: 0 });
    expect(store.get_command(id)?.command).toBe("loginctl lock-session");
  });

  test("refuses another app's file or a newer one", async () => {
    const { store } = fresh();
    await expect(store.get_import_preview("commands", "json", JSON.stringify({ app: "x-tasks", kind: "commands", version: 1, tables: { commands: [] } }))).rejects.toThrow("not made by X-Control");
    await expect(store.get_import_preview("commands", "json", JSON.stringify({ app: "x-control", kind: "commands", version: 99, tables: { commands: [] } }))).rejects.toThrow("newer");
  });
});

describe("cross-app item calls", () => {
  test("lists kinds, searches, gets, and tracks changes including deletions", async () => {
    const { store } = fresh();
    expect(await store.list_item_kinds()).toEqual([{ kind: "command", label: "Run command" }]);

    const lock = store.save_command({ name: "Lock screen", command: "loginctl lock-session" });
    const sleep = store.save_command({ name: "Sleep", command: "systemctl suspend" });

    const found = await store.search_items("lock");
    expect(found).toEqual([
      expect.objectContaining({
        id: lock,
        kind: "command",
        title: "Lock screen",
        snippet: "loginctl lock-session",
        link: `x-control://command/${encodeURIComponent(lock)}`,
        status: "",
        detail: { command: "loginctl lock-session" },
      }),
    ]);

    const got = await store.get_items([sleep, "missing"]);
    expect(got.map((item) => item.id)).toEqual([sleep]);

    store.remove_command(sleep);
    const changes = await store.list_item_changes(null, 10);
    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: lock, kind: "command", is_deleted: false, title: "Lock screen" }),
        expect.objectContaining({ id: sleep, kind: "command", is_deleted: true }),
      ]),
    );
  });
});

describe("settings", () => {
  test("lay the stored values over the defaults", () => {
    const { store } = fresh();
    expect(store.get_settings()["history_days"]).toBe(180);
    store.set_setting("history_days", 30);
    expect(store.get_settings()["history_days"]).toBe(30);
  });

  test("export without this device's own and import only known keys", () => {
    const { store } = fresh();
    store.set_setting("history_days", 30);
    store.set_setting("notification_mirrors", ["desk"]);
    const file = store.export_settings();
    expect(file.settings).not.toHaveProperty("notification_mirrors");

    const target = fresh();
    const edited = JSON.stringify({ ...file, settings: { ...file.settings, unknown_key: 1, notification_mirrors: ["other"] } });
    expect(target.store.import_settings(edited)).toEqual({ changed: 1, unchanged: 0 });
    expect(target.store.get_settings()).toMatchObject({ history_days: 30, notification_mirrors: [] });
    expect(target.store.get_settings()).not.toHaveProperty("unknown_key");
  });

  test("keep a password an older X-Control stored hidden, out of an export and out of sync", () => {
    const { store, database } = fresh();
    expect(store.get_settings()).not.toHaveProperty("home_assistant.password");
    database.prepare("INSERT INTO settings (key, value) VALUES ('home_assistant.password', '\"broker-pass\"')").run();
    expect(JSON.stringify(store.get_settings())).not.toContain("broker-pass");
    expect(JSON.stringify(store.export_settings(true))).not.toContain("broker-pass");
    expect(app.settings_store.local_keys).toContain("home_assistant.password");
  });
});

describe("the database", () => {
  test("needs no upgrade once opened, and keeps what an older X-Control left in it", () => {
    const { database } = fresh();
    expect(app.needs_upgrade(database)).toBe(false);
    database.prepare("INSERT INTO paired_devices (id, name, type, certificate, paired_at) VALUES ('a', 'Phone', 'phone', 'PEM', '2026-11-25T00:00:00.000Z')").run();
    app.open_store(database);
    expect(database.prepare("SELECT name FROM paired_devices").all()).toEqual([{ name: "Phone" }]);
  });
});

describe("an older X-Control's database", () => {
  test("keeps its history's days and its commands' versions, each wrapped as the item history keeps them", () => {
    const database = new DatabaseSync(":memory:");
    app.open_store(database);
    const store = app.bind_methods(() => database, () => undefined) as unknown as ControlStoreMethods;
    const id = store.save_command({ name: "Lock", command: "loginctl lock-session" });
    // As an older X-Control left them: the days under their old key, and a version as the command's own row.
    database.prepare("INSERT INTO settings (key, value) VALUES ('history.keep_days', '30')").run();
    database.prepare("UPDATE command_versions SET snapshot = ?").run(JSON.stringify({ id, name: "Lock", command: "loginctl lock-session", position: 0 }));

    app.open_store(database);

    expect(store.get_settings()).toMatchObject({ history_days: 30 });
    expect(store.get_settings()).not.toHaveProperty("history.keep_days");
    expect(store.list_item_history("command", id)).toEqual([expect.objectContaining({ item_name: "Lock", summary: "loginctl lock-session" })]);
  });
});
