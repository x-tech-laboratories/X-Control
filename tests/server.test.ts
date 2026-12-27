import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

import { run_server, type RunningServer } from "@x-tech-laboratories/x-app/app/server";
import type { HostContext } from "@x-tech-laboratories/x-app/app/services";
import { hash_password } from "@x-tech-laboratories/x-app/server/passwords";
import { decode_pairing_offer } from "@x-tech-laboratories/x-app/sync_seal";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { app } from "../src/app.ts";
import { control_services } from "../src/server/services.ts";

// A port nothing listens on yet.
async function free_port(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });
}

let running: RunningServer;
let folder: string;
let cookie = "";

const post = (url: string, payload: unknown, signed_in = true) => running.server.inject({ method: "POST", url, payload: payload as object, headers: signed_in ? { cookie } : {} });

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), "x-control-server-"));
  const config = join(folder, "config.json");
  // The sample computer, so nothing touches the user's desktop.
  writeFileSync(config, JSON.stringify({ database: join(folder, "data", "control.db"), backups_folder: join(folder, "backups"), sync_address: "https://control.example.org/api/", system: "sample" }));
  const accounts = join(folder, "admins");
  writeFileSync(accounts, `admin:${hash_password("secret words")}\n`);
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  running = await run_server(app, {
    web_folder: pathToFileURL(join(folder, "web")),
    argv: ["--port", String(await free_port()), "--host", "127.0.0.1"],
    env: { X_CONTROL_CONFIG: config, X_CONTROL_PASSWORD_HASH_FILE: accounts, X_CONTROL_DECLARED_FILE: "" },
    services: control_services,
  });
  const login = await running.server.inject({ method: "POST", url: "/api/login", payload: { name: "admin", password: "secret words" } });
  cookie = String(login.headers["set-cookie"]).split(";")[0]!;
});

afterAll(async () => {
  await running.stop();
  rmSync(folder, { recursive: true, force: true });
});

describe("the server", () => {
  test("asks for a sign-in before any call", async () => {
    expect((await post("/api/this_device/run_own_command", ["lock_session", {}], false)).statusCode).toBe(401);
    expect((await post("/api/call/list_commands", [], false)).statusCode).toBe(401);
  });

  test("lets linked devices reach its sync without signing in, and gives only an admin a pairing code", async () => {
    const stranger = await running.server.inject({ method: "POST", url: "/api/sync/peer", headers: { "content-type": "application/octet-stream", "x-sync-device": "NOBODY" }, payload: Buffer.alloc(64) });
    expect(stranger.statusCode).toBe(403);
    expect((await post("/api/sync/create_pairing_code", [], false)).statusCode).toBe(401);

    const made = await post("/api/sync/create_pairing_code", []);
    const offer = decode_pairing_offer((JSON.parse(made.body) as { code: string }).code);
    // The server also offers its libp2p addresses wherever it has a network to listen on.
    expect(offer).toMatchObject({ app: "x-control", addresses: expect.arrayContaining(["https://control.example.org/api/"]) });
  });

  test("answers calls in order or by name", async () => {
    const by_list = await post("/api/call/save_command", [{ name: "Lock", command: "loginctl lock-session" }]);
    expect(by_list.statusCode).toBe(200);
    const by_name = await post("/api/call/get_command", { id: JSON.parse(by_list.body) });
    expect(JSON.parse(by_name.body).name).toBe("Lock");
  });

  test("runs a command on this device for its own page", async () => {
    expect((await post("/api/this_device/run_own_command", ["media_pause", { player: "music" }], false)).statusCode).toBe(401);
    expect((await post("/api/this_device/run_own_command", ["media_pause", { player: "music" }])).statusCode).toBe(200);
    const rows = JSON.parse((await post("/api/call/list_device_status", [])).body) as { plugin: string; key: string; value: unknown }[];
    expect(rows.find((row) => row.plugin === "mpris" && row.key === "player:music")?.value).toMatchObject({ is_playing: false });
  });

  // A token with the grants given, as an admin makes one under Settings, and a command posted or run through MCP with it.
  async function token_with(...grants: string[]): Promise<string> {
    const made = await post("/api/account/tokens", { name: grants.join(" "), grants });
    expect(made.statusCode).toBe(201);
    return (JSON.parse(made.body) as { token: string }).token;
  }
  const run_as = (token: string, command: string, args: object = {}) =>
    running.server.inject({ method: "POST", url: "/api/this_device/run_own_command", payload: [command, args], headers: { authorization: `Bearer ${token}` } });
  const run_by_mcp = (token: string, command: string, args: object = {}) =>
    running.server.inject({
      method: "POST",
      url: "/api/mcp",
      payload: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "run_tool", arguments: { name: "run_own_command", arguments: { command, args } } } },
      headers: { authorization: `Bearer ${token}`, accept: "application/json, text/event-stream" },
    });
  const lock_row = async () => (JSON.parse((await post("/api/call/list_device_status", [])).body) as { plugin: string; value: unknown }[]).find((row) => row.plugin === "lock")?.value;

  test("lets a token run only the commands whose scope it was granted, a sensitive one never by an ordinary grant", async () => {
    const reader = await token_with("data:use");
    const media = await token_with("commands.media:use");
    const standard = await token_with("data:use", "commands:use");
    const power = await token_with("commands.power:use");
    const lock = await token_with("commands.lock:use");
    const pause = ["media_pause", { player: "music" }] as const;
    expect((await run_as(reader, ...pause)).statusCode).toBeGreaterThanOrEqual(400);
    expect((await run_as(media, ...pause)).statusCode).toBe(200);
    expect((await run_as(standard, ...pause)).statusCode).toBe(200);
    for (const token of [reader, media, standard, power]) {
      const refused = await run_as(token, "lock_session");
      expect(refused.statusCode).toBeGreaterThanOrEqual(400);
      expect(refused.body).toContain("commands.lock:use");
      expect((await run_as(token, "run_saved_command", { id: "any" })).body).toContain("commands.run:use");
    }
    expect(await lock_row()).toBe(false);
    expect((await run_as(lock, "lock_session")).statusCode).toBe(200);
    expect(await lock_row()).toBe(true);
  });

  test("holds a token to the same scopes through MCP", async () => {
    const standard = await token_with("data:use", "commands:use");
    expect((await run_by_mcp(standard, "power_suspend")).body).toContain("commands.power:use");
    const allowed = await run_by_mcp(standard, "media_play", { player: "music" });
    expect(allowed.body).toContain("done");
    expect(allowed.body).not.toMatch(/needs the grant|isError":true/);
  });

  test("describes every call in its OpenAPI document, the host's own under their tables", async () => {
    const response = await running.server.inject({ method: "GET", url: "/api/openapi.json", headers: { cookie } });
    const paths = Object.keys((JSON.parse(response.body) as { paths: Record<string, unknown> }).paths);
    for (const path of ["/api/this_device/run_own_command", "/api/call/list_device_status", "/api/call/list_commands", "/api/call/export_catalogue", "/api/call/list_item_kinds", "/api/call/export_settings", "/api/call/restore_item_version"]) expect(paths).toContain(path);
  });

  test("refuses a call it does not know", async () => {
    expect((await post("/api/call/drop_everything", [])).statusCode).toBeGreaterThanOrEqual(400);
  });
});

describe("control_services plugins_changed", () => {
  test("reloads added and removed folder plugins without restarting", async () => {
    const temp = mkdtempSync(join(tmpdir(), "x-control-plugins-"));
    const plugins_folder = join(temp, "plugins");
    mkdirSync(plugins_folder, { recursive: true });
    const database = new DatabaseSync(":memory:");
    app.open_store(database);
    const notices: Parameters<HostContext["notify"]>[0][] = [];

    const context: HostContext = {
      kind: "server",
      database: () => database,
      profile: temp,
      device_name: "Test server",
      config: { database: join(temp, "control.db"), system: "sample" },
      config_file: null,
      declared_tokens: () => [],
      reread_declared_tokens: () => undefined,
      files: null,
      plugins_folder,
      declared_file: "",
      announce: () => undefined,
      wrote: () => undefined,
      emit: () => undefined,
      side_database: () => database,
      back_up: async () => undefined,
      window_in_front: () => false,
      icon_path: null,
      notify: (notice) => void notices.push(notice),
      withdraw: () => undefined,
    };

    const services = await control_services(context);
    try {
      // Add a folder plugin that tells the user as it starts and stops, then notify plugins_changed.
      const plugin_dir = join(plugins_folder, "test-ping");
      mkdirSync(plugin_dir, { recursive: true });
      writeFileSync(join(plugin_dir, "package.json"), JSON.stringify({ name: "test-ping", "x-plugin": { server: "server.mjs" } }));
      writeFileSync(
        join(plugin_dir, "server.mjs"),
        `export default {
          id: "x-control.test-ping",
          name: "Test Ping",
          version: "1.0.0",
          kind: "status",
          start(ctx) {
            const tell = (title) => ctx.services.notify({ kind: "ping", key: "test-ping", title, body: "" });
            tell("started");
            ctx.on_stop(() => tell("stopped"));
          },
        };\n`,
      );
      services.plugins_changed?.();
      await vi.waitFor(() => expect(notices.map((notice) => notice.title)).toEqual(["started"]));

      // Remove the folder plugin, then notify plugins_changed again.
      rmSync(plugin_dir, { recursive: true, force: true });
      services.plugins_changed?.();
      await vi.waitFor(() => expect(notices.map((notice) => notice.title)).toEqual(["started", "stopped"]));
    } finally {
      await services.stop();
      database.close();
      rmSync(temp, { recursive: true, force: true });
    }
  });
});
