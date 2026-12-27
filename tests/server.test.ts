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
import type { ComputerMethods } from "../src/shared/computer/api.ts";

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
  // The sample computer, off the network's usual ports and with discovery off, so it never meets the user's devices.
  writeFileSync(config, JSON.stringify({ database: join(folder, "data", "control.db"), backups_folder: join(folder, "backups"), sync_address: "https://control.example.org/api/", device_name: "Server", system: "sample", kdeconnect: { discovery: false, tcp_ports: [44716, 44730] } }));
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
    expect((await post("/api/devices/list_devices", [], false)).statusCode).toBe(401);
    expect((await post("/api/call/list_commands", [], false)).statusCode).toBe(401);
  });

  test("lets paired devices reach its sync without signing in, and gives only an admin a pairing code", async () => {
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

  test("tells about this device, as its config names it, and lists none other yet", async () => {
    const device = await post("/api/devices/get_this_device", []);
    expect(JSON.parse(device.body)).toMatchObject({ name: "Server", type: "desktop", discovery: false });
    expect(JSON.parse((await post("/api/devices/list_devices", [])).body)).toEqual([]);
  });

  test("reads the sample computer and its link to Home Assistant", async () => {
    expect(JSON.parse((await post("/api/computer/get_home_assistant_status", [])).body)).toMatchObject({ state: "off" });
    expect((await post("/api/computer/list_readings", [])).statusCode).toBe(200);
    expect(JSON.parse((await post("/api/system_bridge/get_system_bridge_status", [])).body)).toMatchObject({ state: "off" });
  });

  test("runs a command on this device for its own page", async () => {
    expect((await post("/api/this_device/run_own_command", ["media_pause", { player: "music" }], false)).statusCode).toBe(401);
    expect((await post("/api/this_device/run_own_command", ["media_pause", { player: "music" }])).statusCode).toBe(200);
    const rows = JSON.parse((await post("/api/call/list_device_status", [])).body) as { plugin: string; key: string; value: unknown }[];
    expect(rows.find((row) => row.plugin === "mpris" && row.key === "player:music")?.value).toMatchObject({ is_playing: false });
  });

  test("describes every call in its OpenAPI document, the host's own under their tables", async () => {
    const response = await running.server.inject({ method: "GET", url: "/api/openapi.json", headers: { cookie } });
    const paths = Object.keys((JSON.parse(response.body) as { paths: Record<string, unknown> }).paths);
    for (const path of ["/api/devices/list_devices", "/api/devices/run_device_action", "/api/computer/list_readings", "/api/system_bridge/list_system_bridge_keys", "/api/call/list_commands", "/api/call/export_catalogue", "/api/call/list_item_kinds", "/api/call/export_settings", "/api/call/restore_item_version"]) expect(paths).toContain(path);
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
    let announcements = 0;

    const context: HostContext = {
      kind: "server",
      database: () => database,
      profile: temp,
      device_name: "Test server",
      config: { database: join(temp, "control.db"), system: "sample", identity_file: join(temp, "identity.json"), kdeconnect: { discovery: false, tcp_ports: [44740, 44750] } },
      config_file: null,
      declared_tokens: () => [],
      reread_declared_tokens: () => undefined,
      files: null,
      plugins_folder,
      declared_file: "",
      announce: () => {
        announcements++;
      },
      wrote: () => undefined,
      emit: () => undefined,
      side_database: () => database,
      back_up: async () => undefined,
      window_in_front: () => false,
      icon_path: null,
      notify: () => undefined,
      withdraw: () => undefined,
    };

    const services = await control_services(context);
    try {
      const computer = services.tables?.computer?.methods as ComputerMethods;
      const before = await computer.list_readings();
      expect(before.some((reading) => reading.name === "Test ping")).toBe(false);

      // Add a folder plugin providing an entity reading, then notify plugins_changed.
      const plugin_dir = join(plugins_folder, "test-ping");
      mkdirSync(plugin_dir, { recursive: true });
      writeFileSync(join(plugin_dir, "package.json"), JSON.stringify({ name: "test-ping", "x-plugin": { server: "server.mjs" } }));
      writeFileSync(
        join(plugin_dir, "server.mjs"),
        `export default {
          id: "x-control.test-ping",
          name: "Test Ping",
          version: "1.0.0",
          kind: "computer",
          start(ctx) {
            ctx.provide("entities", "test-ping", {
              list: () => [{ id: "ping", name: "Test ping", kind: "sensor", read: () => "pong" }],
            });
          },
        };\n`,
      );

      const count_before_add = announcements;
      services.plugins_changed?.();
      await vi.waitFor(async () => {
        expect(announcements).toBeGreaterThan(count_before_add);
        const readings = await computer.list_readings();
        expect(readings.some((reading) => reading.name === "Test ping" && reading.value === "pong")).toBe(true);
      });

      // Remove the folder plugin, then notify plugins_changed again.
      rmSync(plugin_dir, { recursive: true, force: true });
      const count_before_remove = announcements;
      services.plugins_changed?.();
      await vi.waitFor(async () => {
        expect(announcements).toBeGreaterThan(count_before_remove);
        const readings = await computer.list_readings();
        expect(readings.some((reading) => reading.name === "Test ping")).toBe(false);
      });
    } finally {
      await services.stop();
      database.close();
      rmSync(temp, { recursive: true, force: true });
    }
  });
});
