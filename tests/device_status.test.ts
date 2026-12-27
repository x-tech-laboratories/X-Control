// X-Control's own devices linked through X-App: two or three real daemons' cores on a pretend computer, each with a
// real sync peer of X-Control's app, linked over an in-memory network, so the rows about each device and the commands
// they ask of each other pass X-App's checks as they would between computers.

import { DatabaseSync } from "node:sqlite";

import { check_permission, template_grants, type PermissionEntry } from "@x-tech-laboratories/x-app/permissions";
import { set_holder_grant, set_holder_template, forget_holder, this_device } from "@x-tech-laboratories/x-app/permission_store";
import { services_ask_device } from "@x-tech-laboratories/x-app/app/services";
import { create_sync_peer, type SyncPeer } from "@x-tech-laboratories/x-app/sync_peer";
import { peer_device_header, peer_key_header, type PeerIdentity, type PeerRecord, type PeerStorage, type RequestView } from "@x-tech-laboratories/x-app/sync_protocol";
import { afterEach, describe, expect, test } from "vitest";

import { app } from "../src/app.ts";
import { start_control, type Control } from "../src/server/control.ts";
import { this_device_methods, this_device_table } from "../src/server/device_status.ts";
import { bundled_plugins } from "../src/server/plugins/bundled.ts";
import { sample_computer, type SampleComputer } from "../src/server/system/sample.ts";
import { control_permission_scopes, feature_commands, position_now, type PlayerStatus } from "../src/shared/device_status/features.ts";
import { write_own_status } from "../src/shared/device_status/store.ts";
import { write_setting } from "@x-tech-laboratories/x-app/settings";
import { clipboard_every_ms } from "../src/server/plugins/clipboard.ts";
import { steady_position } from "../src/server/plugins/mpris.ts";
import type { Notice } from "../src/shared/notices.ts";
import { commands_feature } from "../src/shared/commands/store.ts";

// ── Devices ──────────────────────────────────────────────────────────────────

function memory_storage(): PeerStorage {
  let identity: PeerIdentity | null = null;
  let peers: PeerRecord[] = [];
  return {
    read_identity: () => identity,
    write_identity: (written) => void (identity = written),
    read_peers: () => peers,
    write_peers: (written) => void (peers = written),
    back_up_before_replace: () => undefined,
  };
}

// Delivers each call to the device answering at the address's origin, but not between two devices cut apart.
class Network {
  devices = new Map<string, SyncPeer>();
  cut = new Set<string>();
  fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const device = this.devices.get(url.origin);
    const headers = init?.headers as Record<string, string> | undefined;
    if (!device || this.cut.has(`${headers?.[peer_device_header] ?? ""}|${device.device}`)) throw new TypeError("fetch failed", { cause: new Error("connect ECONNREFUSED") });
    if (url.pathname.endsWith("/sync/peer/hello")) return new Response(JSON.stringify(device.hello()), { status: 200 });
    const reply = await device.answer({ device: headers?.[peer_device_header] ?? "", key: headers![peer_key_header], body: new Uint8Array(init!.body as Uint8Array) });
    return new Response(reply.body as BodyInit, { status: reply.status });
  };
}

interface Device {
  id: string;
  name: string;
  peer: SyncPeer;
  database: DatabaseSync;
  control: Control;
  computer: SampleComputer;
  notices: Notice[];
  withdrawn: string[];
}

const cleanups: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function device(network: Network, name: string): Promise<Device> {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  app.open_store(database);
  const computer = sample_computer();
  const notices: Notice[] = [];
  const withdrawn: string[] = [];
  let control: Control | null = null;
  const address = `https://${name.toLowerCase()}.lan:3920/`;
  const peer = create_sync_peer({
    app: app.id,
    engine: app.sync_engine,
    database: () => database,
    storage: memory_storage(),
    device_name: name,
    addresses: () => [address],
    fetch: network.fetch,
    retry_after_failure_ms: 0,
    commands: app.sync_commands({ database: () => database, services: () => ({ stop: () => undefined, own: control?.device_status }) }),
  });
  network.devices.set(new URL(address).origin, peer);
  control = await start_control({
    database: () => database,
    system: computer,
    plugins: bundled_plugins,
    notify: (notice) => notices.push(notice),
    withdraw: (key) => void withdrawn.push(key),
    device_name: name,
    ask_device: services_ask_device(peer),
    on_change: () => {},
    log: () => {},
  });
  cleanups.push(() => control!.stop());
  cleanups.push(() => peer.stop());
  return { id: peer.device, name, peer, database, control, computer, notices, withdrawn };
}

async function linked(first: Device, second: Device): Promise<void> {
  await second.peer.pair_device(first.peer.create_pairing_code().code);
}

// Syncs every device and runs what reached it, a few rounds, so rows, requests and answers go the whole way.
async function settle(...devices: Device[]): Promise<void> {
  for (let round = 0; round < 4; round += 1) {
    for (const each of devices) await each.peer.sync_now();
    await Promise.all(devices.map((each) => each.peer.run_requests()));
  }
}

function rows_about(on: Device, about: Device): Record<string, unknown> {
  const rows = on.database.prepare("SELECT plugin, key, value FROM device_status WHERE device = ?").all(about.id) as { plugin: string; key: string; value: string }[];
  return Object.fromEntries(rows.map((row) => [`${row.plugin}.${row.key}`, JSON.parse(row.value) as unknown]));
}

async function asked(asker: Device, to: Device, command: string, args?: unknown): Promise<RequestView> {
  const request = asker.peer.ask_device(to.id, command, args);
  await settle(asker, to);
  return asker.peer.get_request(request.id)!;
}

// Every command but those only a phone answers.
const computer_commands = Object.keys(feature_commands).filter((name) => !["silence_ringer", "send_message"].includes(name));

// ── State ────────────────────────────────────────────────────────────────────

describe("the rows about each device", () => {
  test("each device writes its battery, network and commands about itself, and a linked device is sent them", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(laptop, desktop);
    await laptop.control.device_status.refresh();
    await desktop.control.device_status.refresh();
    await settle(laptop, desktop);

    expect(this_device(laptop.database)).toBe(laptop.id);
    expect(rows_about(desktop, laptop)).toMatchObject({ "battery.charge": 64, "battery.is_charging": false, "connectivity_report.online": expect.any(Boolean), "device.commands": computer_commands });
    // Each holds its own rows and the other's.
    const laptop_rows = laptop.database.prepare("SELECT DISTINCT device FROM device_status").all() as { device: string }[];
    expect(laptop_rows.map((row) => row.device).sort()).toEqual([desktop.id, laptop.id].sort());
  });

  test("a changed value is written once and reaches the other device; an unchanged one writes nothing", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(laptop, desktop);
    await laptop.control.device_status.refresh();
    expect(write_own_status(laptop.database, laptop.id, "battery", "status", { charge: 64, is_charging: false })).toBe(false);
    laptop.computer.battery = async () => ({ charge: 30, is_charging: true });
    await laptop.control.device_status.refresh();
    await settle(laptop, desktop);
    expect(rows_about(desktop, laptop)).toMatchObject({ "battery.charge": 30, "battery.is_charging": true });
  });

  test("a plugin turned off takes its rows and its commands away", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    await linked(laptop, await device(network, "Desktop"));
    await laptop.control.device_status.catch_up();
    expect(rows_about(laptop, laptop)["battery.charge"]).toBe(64);
    await laptop.control.plugins.disable("battery");
    await laptop.control.plugins.disable("findmyphone");
    await laptop.control.device_status.refresh();
    const mine = rows_about(laptop, laptop);
    expect(mine["battery.charge"]).toBeUndefined();
    expect(mine["device.commands"]).toEqual(computer_commands.filter((name) => name !== "ring"));
  });

  test("a device without status is sent none of another's battery, and one given status alone is", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    const tablet = await device(network, "Tablet");
    await linked(laptop, desktop);
    await linked(laptop, tablet);
    forget_holder(laptop.database, desktop.id);
    forget_holder(laptop.database, tablet.id);
    set_holder_grant(laptop.database, desktop.id, { domain: "data", scope: "clipboard", level: "view" });
    set_holder_grant(laptop.database, tablet.id, { domain: "data", scope: "status", level: "view" });
    await laptop.control.device_status.refresh();
    await settle(laptop, desktop, tablet);
    expect(rows_about(desktop, laptop)["battery.charge"]).toBeUndefined();
    expect(rows_about(tablet, laptop)["battery.charge"]).toBe(64);
  });

  test("a device at Full access cannot write another device's row: neither a new one nor a change to one it holds", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(laptop, desktop);
    set_holder_template(laptop.database, desktop.id, "full_access");
    await laptop.control.device_status.refresh();
    await desktop.control.device_status.refresh();
    await settle(laptop, desktop);
    expect(rows_about(desktop, laptop)["battery.charge"]).toBe(64);

    // The desktop changes its copy of the laptop's battery, and makes a row about a device that is not there.
    desktop.database.prepare("UPDATE device_status SET value = '0', changed_at = ? WHERE device = ? AND plugin = 'battery' AND key = 'charge'").run(Date.now() + 1000, laptop.id);
    desktop.database.prepare("INSERT INTO device_status (device, plugin, key, scope, value, changed_at) VALUES (?, 'battery', 'charge', 'status', '0', ?)").run("f".repeat(32), Date.now());
    await settle(laptop, desktop);
    expect(rows_about(laptop, laptop)["battery.charge"]).toBe(64);
    expect(laptop.database.prepare("SELECT 1 FROM device_status WHERE device = ?").get("f".repeat(32))).toBeUndefined();
    // Its own rows still come over.
    expect(rows_about(laptop, desktop)["battery.charge"]).toBe(64);
  });

  test("a device's rows travel only from itself, never passed on by a device between", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    const tablet = await device(network, "Tablet");
    await linked(desktop, laptop);
    await linked(desktop, tablet);
    network.cut.add(`${laptop.id}|${tablet.id}`).add(`${tablet.id}|${laptop.id}`);
    await settle(laptop, desktop, tablet);
    // The laptop and the tablet met through the desktop and give each other everything, but are never linked directly.
    set_holder_template(tablet.database, laptop.id, "full_access");
    set_holder_template(laptop.database, tablet.id, "full_access");
    await laptop.control.device_status.refresh();
    await settle(laptop, desktop, tablet);
    expect(rows_about(desktop, laptop)["battery.charge"]).toBe(64);
    expect(rows_about(tablet, laptop)["battery.charge"]).toBeUndefined();
  });
});

// ── Commands ─────────────────────────────────────────────────────────────────

describe("commands between devices", () => {
  test("ping, ring and the clipboard each reach the computer asked", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(laptop, desktop);

    expect(await asked(laptop, desktop, "send_ping")).toMatchObject({ state: "done", scope: "find" });
    expect(desktop.notices).toContainEqual(expect.objectContaining({ kind: "ping", title: "Ping from Laptop", body: "Ping!" }));
    expect(await asked(laptop, desktop, "ring")).toMatchObject({ state: "done" });
    expect(desktop.computer.done).toContain("ring");
    expect(await asked(laptop, desktop, "set_clipboard", { text: "the garden key" })).toMatchObject({ state: "done", scope: "clipboard" });
    expect(desktop.computer.done).toContain("clipboard the garden key");
    expect(await desktop.computer.clipboard.read()).toBe("the garden key");
  });

  test("a device without the command's scope is refused, and the computer does nothing", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(laptop, desktop);
    forget_holder(desktop.database, laptop.id);
    set_holder_grant(desktop.database, laptop.id, { domain: "commands", scope: "find", level: "use" });

    expect(await asked(laptop, desktop, "send_ping")).toMatchObject({ state: "done" });
    expect(await asked(laptop, desktop, "set_clipboard", { text: "not here" })).toMatchObject({ state: "refused" });
    expect(desktop.computer.done).not.toContain("clipboard not here");
  });

  test("a command whose plugin is off fails with the reason", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(laptop, desktop);
    await desktop.control.plugins.disable("findmyphone");
    expect(await asked(laptop, desktop, "ring")).toMatchObject({ state: "failed", reason: "The findmyphone plugin is off on this device." });
    expect(desktop.computer.done).not.toContain("ring");
  });
});

describe("commands on this device itself", () => {
  test("run through the same plugins, and those only another device asks are refused", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    await linked(laptop, await device(network, "Desktop"));
    const own = this_device_methods(laptop.control.device_status, () => ({ id: laptop.id, name: "Laptop" }), laptop.computer);
    await own.run_own_command("speaker_set_muted", { sink: "speakers", muted: true });
    expect(rows_about(laptop, laptop)["systemvolume.sink:speakers"]).toMatchObject({ muted: true });
    await expect(own.run_own_command("ring", {})).rejects.toThrow("Ring is for another device to ask of this one.");
    await expect(own.run_own_command("nonsense", {})).rejects.toThrow("There is no command nonsense.");
    expect(laptop.computer.done).not.toContain("ring");
  });
});

describe("commands on this device from elsewhere", () => {
  test("an AI client nobody signed in is held to the Standard template, and the page is not", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    await linked(laptop, await device(network, "Desktop"));
    const { methods, elsewhere } = this_device_table(laptop.control.device_status, () => ({ id: laptop.id, name: "Laptop" }), laptop.computer);
    await elsewhere.run_own_command("media_pause", { player: "music" });
    for (const command of ["power_shutdown", "lock_session", "run_saved_command", "service_set_running"]) await expect(elsewhere.run_own_command(command, {})).rejects.toThrow(/needs the grant commands\.(power|lock|run):use/);
    await expect(elsewhere.run_own_command("nonsense", {})).rejects.toThrow("There is no command nonsense.");
    expect(laptop.computer.done).toEqual(["media music Pause"]);
    await methods.run_own_command("power_suspend", {});
    expect(laptop.computer.done).toContain("power suspend");
  });
});

// ── Scopes ───────────────────────────────────────────────────────────────────

describe("the scopes", () => {
  const scopes = app.permission_scopes;
  const standard: PermissionEntry[] = template_grants("standard").map((grant) => ({ ...grant, holder: "phone" }));
  const allowed = (domain: "data" | "commands", scope: string, level: "view" | "use") => check_permission(standard, { holder: "phone", domain, level, scope, at: Date.now() }, scopes) === "allowed";

  test("every scope is declared where it has something to read or ask, and the sensitive ones are not in Standard", () => {
    const shared = ["calls", "clipboard", "find", "media", "messages", "notifications", "power", "run", "share", "status"];
    expect(Object.keys(control_permission_scopes.data ?? {}).sort()).toEqual([...shared, "contacts"].sort());
    expect(Object.keys(control_permission_scopes.commands ?? {}).sort()).toEqual([...shared, "lock"].sort());
    expect(allowed("data", "contacts", "view")).toBe(false);
    expect(allowed("commands", "lock", "use")).toBe(false);
    for (const domain of ["data", "commands"] as const) {
      for (const scope of ["power", "run", "messages", "calls"]) expect(allowed(domain, scope, "view")).toBe(false);
      for (const scope of ["status", "find", "clipboard", "media", "share"]) expect(allowed(domain, scope, "view")).toBe(true);
    }
    expect(allowed("data", "notifications", "view")).toBe(false);
    expect(allowed("commands", "notifications", "use")).toBe(true);
    expect(allowed("commands", "power", "use")).toBe(false);
  });

  test("each command is offered in its scope", () => {
    for (const [name, spec] of Object.entries(feature_commands)) expect(app.commands[name]?.scope).toBe(spec.scope);
  });
});

// ── Media and speakers ───────────────────────────────────────────────────────

function changed_at(on: Device, about: Device, plugin: string, key: string): number | undefined {
  const row = on.database.prepare("SELECT changed_at FROM device_status WHERE device = ? AND plugin = ? AND key = ?").get(about.id, plugin, key) as { changed_at: number } | undefined;
  return row?.changed_at;
}

describe("media players and speakers", () => {
  test("each player and speaker is a row, a playing position kept as a start and a rate", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(laptop, desktop);
    await laptop.control.device_status.refresh();
    await settle(laptop, desktop);
    const rows = rows_about(desktop, laptop);
    const music = rows["mpris.player:music"] as PlayerStatus;
    expect(music).toMatchObject({ title: "Sample Song", artist: "Sample Artist", is_playing: true, volume: 70, position: { rate: 1 } });
    expect(Math.abs(position_now(music.position) - 30_000)).toBeLessThan(2000);
    expect(rows["mpris.player:video"]).toMatchObject({ is_playing: false, position: { ms: 30_000, rate: 0 } });
    expect(rows["systemvolume.sink:speakers"]).toEqual({ description: "Speakers", volume: 40_000, max_volume: 65_536, muted: false, is_default: true });
    expect(rows["systemvolume.sink:headphones"]).toMatchObject({ muted: true, is_default: false });
  });

  test("a playing position is not written again while the player keeps time", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    await linked(laptop, await device(network, "Desktop"));
    await laptop.control.device_status.refresh();
    const first = changed_at(laptop, laptop, "mpris", "player:music");
    await new Promise((done) => setTimeout(done, 300));
    await laptop.control.device_status.refresh();
    expect(changed_at(laptop, laptop, "mpris", "player:music")).toBe(first);
    const playing = { name: "music", is_playing: true, position: 30_000 } as Parameters<typeof steady_position>[1];
    const kept = steady_position(undefined, playing, 1000);
    expect(steady_position(kept, { ...playing, position: 31_000 }, 2000)).toBe(kept);
    expect(steady_position(kept, { ...playing, position: 90_000 }, 2000)).toEqual({ at: 2000, ms: 90_000, rate: 1 });
    expect(steady_position(kept, { ...playing, is_playing: false, position: 31_000 }, 2000)).toEqual({ at: 2000, ms: 31_000, rate: 0 });
  });

  test("each media command reaches the computer asked, and what it changed reaches the asker with the answer", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(laptop, desktop);
    await desktop.control.device_status.refresh();
    await settle(laptop, desktop);

    const asks: [string, Record<string, unknown>, string][] = [
      ["media_play_pause", { player: "music" }, "media music PlayPause"],
      ["media_play", { player: "video" }, "media video Play"],
      ["media_pause", { player: "video" }, "media video Pause"],
      ["media_next", { player: "music" }, "media music Next"],
      ["media_previous", { player: "music" }, "media music Previous"],
      ["media_set_position", { player: "music", position: 90_000 }, "media music position 90000"],
      ["media_set_volume", { player: "music", volume: 25 }, "media music volume 25"],
      ["speaker_set_volume", { sink: "speakers", volume: 20_000 }, "sink speakers volume 20000"],
      ["speaker_set_muted", { sink: "speakers", muted: true }, "sink speakers muted true"],
      ["speaker_make_default", { sink: "headphones" }, "sink headphones default"],
    ];
    for (const [command, args, done] of asks) {
      expect(await asked(laptop, desktop, command, args)).toMatchObject({ state: "done", scope: "media" });
      expect(desktop.computer.done).toContain(done);
    }
    // No refresh was asked here: each command wrote its rows before it answered.
    const rows = rows_about(laptop, desktop);
    expect(rows["mpris.player:music"]).toMatchObject({ is_playing: false, volume: 25, position: { ms: 90_000, rate: 0 } });
    expect(rows["systemvolume.sink:speakers"]).toMatchObject({ volume: 20_000, muted: true, is_default: false });
    expect(rows["systemvolume.sink:headphones"]).toMatchObject({ is_default: true });
  });

  test("a media command naming no speaker this computer has fails with the reason", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(laptop, desktop);
    expect(await asked(laptop, desktop, "speaker_set_volume", { sink: "garden", volume: 1 })).toMatchObject({ state: "failed", reason: "This computer has no speaker garden." });
  });

  test("a device without media is refused every media command and sent no players; one given media is", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    const tablet = await device(network, "Tablet");
    await linked(desktop, laptop);
    await linked(desktop, tablet);
    forget_holder(desktop.database, laptop.id);
    forget_holder(desktop.database, tablet.id);
    set_holder_grant(desktop.database, laptop.id, { domain: "commands", scope: "find", level: "use" });
    set_holder_grant(desktop.database, laptop.id, { domain: "data", scope: "status", level: "view" });
    set_holder_grant(desktop.database, tablet.id, { domain: "commands", scope: "media", level: "use" });
    set_holder_grant(desktop.database, tablet.id, { domain: "data", scope: "media", level: "view" });
    await desktop.control.device_status.refresh();
    await settle(laptop, desktop, tablet);

    expect(await asked(laptop, desktop, "media_play_pause", { player: "music" })).toMatchObject({ state: "refused" });
    expect(await asked(laptop, desktop, "speaker_set_muted", { sink: "speakers", muted: true })).toMatchObject({ state: "refused" });
    expect(desktop.computer.done.filter((entry) => entry.startsWith("media") || entry.startsWith("sink"))).toEqual([]);
    expect(rows_about(laptop, desktop)["mpris.player:music"]).toBeUndefined();
    expect(rows_about(laptop, desktop)["battery.charge"]).toBe(64);

    expect(rows_about(tablet, desktop)["mpris.player:music"]).toMatchObject({ title: "Sample Song" });
    expect(await asked(tablet, desktop, "media_play_pause", { player: "music" })).toMatchObject({ state: "done" });
  });
});

// ── Session and power ────────────────────────────────────────────────────────

describe("session and power", () => {
  const power_asks: [string, Record<string, unknown>, string][] = [
    ["lock_session", {}, "lock"],
    ["power_suspend", {}, "power suspend"],
    ["power_hibernate", {}, "power hibernate"],
    ["power_restart", {}, "power restart"],
    ["power_shutdown", {}, "power shutdown"],
    ["power_set_profile", { profile: "performance" }, "power profile performance"],
    ["power_set_brightness", { brightness: 40 }, "power brightness 40"],
    ["power_keep_awake", { on: true }, "power keep awake true"],
  ];

  test("at Standard every power command is refused and no session or power row is sent", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    await desktop.control.device_status.refresh();
    await settle(laptop, desktop);
    expect(rows_about(desktop, desktop)).toMatchObject({ "lock.locked": false, "power.profile": { active: "balanced", available: ["power-saver", "balanced", "performance"] }, "power.brightness": 70, "power.kept_awake": false });

    for (const [command, args] of power_asks) expect(await asked(laptop, desktop, command, args)).toMatchObject({ state: "refused", scope: command === "lock_session" ? "lock" : "power" });
    expect(desktop.computer.done.filter((entry) => entry === "lock" || entry.startsWith("power"))).toEqual([]);
    const seen = rows_about(laptop, desktop);
    expect(seen["lock.locked"]).toBeUndefined();
    expect(seen["power.brightness"]).toBeUndefined();
    expect(seen["battery.charge"]).toBe(64);
  });

  test("given power and lock, each command reaches the computer asked, and the rows it changed come with the answer", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    set_holder_grant(desktop.database, laptop.id, { domain: "commands", scope: "power", level: "use" });
    set_holder_grant(desktop.database, laptop.id, { domain: "data", scope: "power", level: "view" });
    await desktop.control.device_status.refresh();
    await settle(laptop, desktop);
    // Locking is granted apart from the rest, and waits for a device that is away.
    expect(await asked(laptop, desktop, "lock_session")).toMatchObject({ state: "refused" });
    set_holder_grant(desktop.database, laptop.id, { domain: "commands", scope: "lock", level: "use" });

    for (const [command, args, done] of power_asks) {
      expect(await asked(laptop, desktop, command, args)).toMatchObject({ state: "done", scope: command === "lock_session" ? "lock" : "power" });
      expect(desktop.computer.done).toContain(done);
    }
    expect(rows_about(laptop, desktop)).toMatchObject({ "lock.locked": true, "power.profile": { active: "performance" }, "power.brightness": 40, "power.kept_awake": true });
    expect(await asked(laptop, desktop, "power_set_profile", { profile: "turbo" })).toMatchObject({ state: "failed", reason: "The power profile is one of power-saver, balanced, performance." });
  });
});

// ── Readings ─────────────────────────────────────────────────────────────────

describe("readings, services and typing", () => {
  test("a computer's load, disks, network and temperatures reach a device at Standard; its session use does not", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    await desktop.control.device_status.refresh();
    await new Promise((done) => setTimeout(done, 20));
    await desktop.control.device_status.refresh();
    await settle(laptop, desktop);
    const rows = rows_about(laptop, desktop);
    expect(rows).toMatchObject({
      "processor.processor": { model: "Sample Processor 4-Core", cores: 4, busy: expect.any(Number) },
      "processor.memory": { used: expect.any(Number), total_gib: 16, swap_used: 13 },
      "processor.gpu:card0": { name: "sample", memory_used: 30 },
      "processor.started": expect.any(Number),
      "processor.restart_needed": false,
      "disks.disk:/": { used: 58, total_gib: 500, free_gib: 212 },
      "disks.traffic": { read_kb: expect.any(Number), written_kb: expect.any(Number) },
      "network.address": "192.168.1.40",
      "network.wifi": { network: "Sample Network", signal_dbm: expect.any(Number) },
      "network.card:eth0": { download_kb: expect.any(Number), upload_kb: expect.any(Number) },
      "temperatures.sensor:cpu_package": { label: "Processor package", celsius: expect.any(Number) },
    });
    // A card that is down is left out.
    expect(rows["network.card:wlan0"]).toBeUndefined();
    expect(Object.keys(rows).filter((key) => key.startsWith("session.") || key.startsWith("system_services."))).toEqual([]);
    expect(rows_about(desktop, desktop)).toMatchObject({ "session.user": "sample", "session.idle_since": null, "session.camera": false, "session.speakers": true });
  });

  test("granted run, a device starts and stops the services named and types; at Standard it does neither", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    write_setting(desktop.database, "plugins", { system_services: { enabled: true, settings: { system_units: "backup.service", user_units: "syncthing.service" } } });
    await desktop.control.after_change(null);
    await desktop.control.device_status.refresh();
    expect(await asked(laptop, desktop, "service_set_running", { service: "system:backup.service", running: true })).toMatchObject({ state: "refused", scope: "run" });
    expect(await asked(laptop, desktop, "type_text", { text: "hello" })).toMatchObject({ state: "refused", scope: "run" });
    expect(desktop.computer.done).toEqual([]);

    set_holder_grant(desktop.database, laptop.id, { domain: "commands", scope: "run", level: "use" });
    set_holder_grant(desktop.database, laptop.id, { domain: "data", scope: "run", level: "view" });
    expect(await asked(laptop, desktop, "service_set_running", { service: "system:backup.service", running: true })).toMatchObject({ state: "done" });
    expect(rows_about(laptop, desktop)).toMatchObject({ "system_services.service:system:backup.service": { unit: "backup.service", user: false, state: "active", running: true }, "system_services.service:user:syncthing.service": { user: true, running: true } });
    expect(await asked(laptop, desktop, "service_set_running", { service: "system:sshd.service", running: false })).toMatchObject({ state: "failed", reason: expect.stringContaining("names no such service") });
    expect(await asked(laptop, desktop, "type_text", { text: "hello" })).toMatchObject({ state: "done" });
    expect(desktop.computer.done).toEqual(["start backup.service", "type hello"]);
  });
});

// ── Notifications ────────────────────────────────────────────────────────────

describe("notifications", () => {
  const notice = (title: string, app = "Mail", body = "A new message") => ({ app, title, body, urgency: "normal" as const });
  const notice_rows = (on: Device, about: Device) => Object.entries(rows_about(on, about)).filter(([key]) => key.startsWith("notification.notice:"));
  // Waits for what a notification shown or closed writes, which needs no refresh but runs after the listener.
  const written = () => new Promise((done) => setTimeout(done, 20));

  test("each notification shown is a row at once, gone at once when it closes; X-Control's own are left out", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    await linked(laptop, await device(network, "Desktop"));
    await laptop.control.device_status.catch_up();

    const id = laptop.computer.show_desktop_notice(notice("Lunch?"), ["Reply", "Mark as read"]);
    laptop.computer.show_desktop_notice(notice("Ping from Desktop", "X-Control", "Ping!"));
    await written();
    expect(notice_rows(laptop, laptop)).toEqual([[`notification.notice:${id}`, { app: "Mail", title: "Lunch?", body: "A new message", at: expect.any(Number), actions: ["Reply", "Mark as read"] }]]);
    laptop.computer.close_desktop_notice(id);
    await written();
    expect(notice_rows(laptop, laptop)).toEqual([]);
  });

  test("a device keeps the newest fifty, and a long text is cut", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    await linked(laptop, await device(network, "Desktop"));
    await laptop.control.device_status.catch_up();
    const first = laptop.computer.show_desktop_notice(notice("first", "Mail", "x".repeat(2000)));
    for (let index = 0; index < 54; index += 1) laptop.computer.show_desktop_notice(notice(`number ${index}`));
    await written();
    const rows = notice_rows(laptop, laptop);
    expect(rows).toHaveLength(50);
    expect(rows.some(([key]) => key === `notification.notice:${first}`)).toBe(false);
    const second = laptop.computer.show_desktop_notice(notice("long", "Mail", "y".repeat(2000)));
    await written();
    expect((rows_about(laptop, laptop)[`notification.notice:${second}`] as { body: string }).body).toHaveLength(500);
  });

  test("at Standard no notification is sent, yet dismissing is allowed and reaches the computer", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    await desktop.control.device_status.catch_up();
    const id = desktop.computer.show_desktop_notice(notice("Lunch?"));
    await written();
    await settle(laptop, desktop);
    expect(notice_rows(laptop, desktop)).toEqual([]);

    expect(await asked(laptop, desktop, "notification_dismiss", { id })).toMatchObject({ state: "done", scope: "notifications" });
    expect(desktop.computer.done).toContain(`notice dismiss ${id}`);
    expect(notice_rows(desktop, desktop)).toEqual([]);

    set_holder_grant(desktop.database, laptop.id, { domain: "data", scope: "notifications", level: "view" });
    desktop.computer.show_desktop_notice(notice("Tea?"));
    desktop.computer.show_desktop_notice(notice("Coffee?"));
    await written();
    await settle(laptop, desktop);
    expect(notice_rows(laptop, desktop).map(([, value]) => (value as { title: string }).title).sort()).toEqual(["Coffee?", "Tea?"]);
    expect(await asked(laptop, desktop, "notification_dismiss_all")).toMatchObject({ state: "done", result: { dismissed: 2 } });
    expect(desktop.computer.done.filter((entry) => entry.startsWith("notice dismiss"))).toHaveLength(3);
    expect(notice_rows(laptop, desktop)).toEqual([]);
  });

  test("a device granted notifications presses a button, and replies only once granted messages too, where the row says it can", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    set_holder_grant(desktop.database, laptop.id, { domain: "data", scope: "notifications", level: "view" });
    await desktop.control.device_status.catch_up();
    const id = desktop.computer.show_desktop_notice(notice("Lunch?"), ["Mark as read"], true);
    const plain = desktop.computer.show_desktop_notice(notice("Update ready"));
    await written();
    await settle(laptop, desktop);
    expect(rows_about(laptop, desktop)[`notification.notice:${id}`]).toMatchObject({ actions: ["Mark as read"], can_reply: true });
    expect(await asked(laptop, desktop, "notification_act", { id, action: "Mark as read" })).toMatchObject({ state: "done", scope: "notifications" });
    expect(await asked(laptop, desktop, "notification_reply", { id, text: "Too soon" })).toMatchObject({ state: "refused", scope: "messages" });
    set_holder_grant(desktop.database, laptop.id, { domain: "commands", scope: "messages", level: "use" });
    expect(await asked(laptop, desktop, "notification_reply", { id, text: "At noon" })).toMatchObject({ state: "done" });
    expect(await asked(laptop, desktop, "notification_reply", { id: plain, text: "Hello" })).toMatchObject({ state: "failed", reason: "The notification takes no reply." });
    expect(desktop.computer.done).toEqual([`notice press ${id} Mark as read`, `notice reply ${id} At noon`]);
  });

  test("a device without the notifications command scope is refused, and nothing is closed", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    forget_holder(desktop.database, laptop.id);
    set_holder_grant(desktop.database, laptop.id, { domain: "commands", scope: "find", level: "use" });
    await desktop.control.device_status.catch_up();
    const id = desktop.computer.show_desktop_notice(notice("Lunch?"));
    await written();
    expect(await asked(laptop, desktop, "notification_dismiss", { id })).toMatchObject({ state: "refused" });
    expect(await asked(laptop, desktop, "notification_dismiss_all")).toMatchObject({ state: "refused" });
    expect(desktop.computer.done.filter((entry) => entry.startsWith("notice dismiss"))).toEqual([]);
  });

  test("a device chosen here has its new notifications shown here and taken back when they close there, with no loop", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    set_holder_grant(desktop.database, laptop.id, { domain: "data", scope: "notifications", level: "view" });
    set_holder_grant(laptop.database, desktop.id, { domain: "data", scope: "notifications", level: "view" });
    await laptop.control.device_status.catch_up();
    await desktop.control.device_status.catch_up();
    // Shown before the laptop chose the desktop, so never shown on the laptop.
    desktop.computer.show_desktop_notice(notice("Old news"));
    await written();
    await settle(laptop, desktop);
    // Each chooses the other, the way a loop would start.
    write_setting(laptop.database, "notification_mirrors", [desktop.id]);
    write_setting(desktop.database, "notification_mirrors", [laptop.id]);
    await laptop.control.after_change(null);
    await desktop.control.after_change(null);

    const id = desktop.computer.show_desktop_notice(notice("Lunch?"));
    await written();
    await settle(laptop, desktop);
    await laptop.control.after_change(null);
    const mirrored = laptop.notices.filter((each) => each.kind === "mirrored_notification");
    expect(mirrored).toEqual([expect.objectContaining({ key: `mirror:${desktop.id}:${id}`, title: "Mail: Lunch?", body: "A new message" })]);

    // The laptop's desktop shows it as X-Control's own notification, which the laptop never reports back.
    laptop.computer.show_desktop_notice({ app: "X-Control", title: "Mail: Lunch?", body: "A new message", urgency: "normal" });
    await written();
    await settle(laptop, desktop);
    await desktop.control.after_change(null);
    expect(notice_rows(desktop, laptop)).toEqual([]);
    expect(desktop.notices.filter((each) => each.kind === "mirrored_notification")).toEqual([]);

    desktop.computer.close_desktop_notice(id);
    await written();
    await settle(laptop, desktop);
    await laptop.control.after_change(null);
    expect(laptop.withdrawn).toContain(`mirror:${desktop.id}:${id}`);
  });
});

// ── Saved commands ───────────────────────────────────────────────────────────

describe("saved commands", () => {
  // Saves a command on the device and lets its plugins hear of it, as a change on its page does.
  async function saved(on: Device, name: string, command: string): Promise<string> {
    const id = commands_feature.methods.save_command(on.database, { name, command });
    await on.control.after_change(null);
    return id;
  }
  const runs = (on: Device) => on.computer.done.filter((entry) => entry.startsWith("run "));

  test("at Standard no saved command is sent and running one is refused, so nothing runs", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    const id = await saved(desktop, "Lock screen", "loginctl lock-session");
    await desktop.control.device_status.refresh();
    await settle(laptop, desktop);
    expect(rows_about(desktop, desktop)["runcommand.saved"]).toEqual([{ id, name: "Lock screen" }]);
    expect(rows_about(laptop, desktop)["runcommand.saved"]).toBeUndefined();
    expect(await asked(laptop, desktop, "run_saved_command", { id })).toMatchObject({ state: "refused", scope: "run" });
    expect(runs(desktop)).toEqual([]);
  });

  test("granted run, a device sees names and ids only and runs a saved command by its id, never anything else", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    set_holder_grant(desktop.database, laptop.id, { domain: "data", scope: "run", level: "view" });
    set_holder_grant(desktop.database, laptop.id, { domain: "commands", scope: "run", level: "use" });
    const id = await saved(desktop, "Lock screen", "loginctl lock-session");
    await settle(laptop, desktop);
    expect(rows_about(laptop, desktop)["runcommand.saved"]).toEqual([{ id, name: "Lock screen" }]);
    // No row about the desktop holds a command line.
    const sent = laptop.database.prepare("SELECT value FROM device_status WHERE device = ?").all(desktop.id) as { value: string }[];
    expect(sent.some((row) => row.value.includes("loginctl"))).toBe(false);

    expect(await asked(laptop, desktop, "run_saved_command", { id })).toMatchObject({ state: "done", result: { name: "Lock screen", exit_code: 0 } });
    expect(runs(desktop)).toEqual(["run loginctl lock-session"]);
    expect(await asked(laptop, desktop, "run_saved_command", { id: "rm -rf ~" })).toMatchObject({ state: "failed", reason: expect.stringContaining("no saved command with that id") });
    expect(await asked(laptop, desktop, "run_saved_command", { id, command: "rm -rf ~" })).toMatchObject({ state: "done" });
    expect(runs(desktop)).toEqual(["run loginctl lock-session", "run loginctl lock-session"]);
  });
});

// ── Share ────────────────────────────────────────────────────────────────────

describe("share", () => {
  test("text and a link reach the computer as its share plugin takes them, told with the sender's name", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    expect(await asked(laptop, desktop, "share_text", { text: "the garden key" })).toMatchObject({ state: "done", scope: "share", result: { copied: true } });
    expect(await asked(laptop, desktop, "share_link", { url: "https://example.org/" })).toMatchObject({ state: "done", result: { opened: true } });
    expect(desktop.computer.done).toEqual(expect.arrayContaining(["clipboard the garden key", "open https://example.org/"]));
    const shared = desktop.notices.filter((notice) => notice.kind === "file_received").map((notice) => [notice.title, notice.body]);
    expect(shared).toEqual([
      [expect.stringMatching(/shared text$/), "the garden key"],
      [expect.stringMatching(/shared a link$/), "https://example.org/"],
    ]);
    expect(shared.every(([title]) => !title!.startsWith("Another"))).toBe(true);
  });

  test("a link that is not a web link is not opened", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    expect(await asked(laptop, desktop, "share_link", { url: "file:///etc/passwd" })).toMatchObject({ state: "failed" });
    expect(desktop.computer.done.filter((entry) => entry.startsWith("open"))).toEqual([]);
  });

  test("a device without the share command scope is refused, and nothing is copied or opened", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    forget_holder(desktop.database, laptop.id);
    set_holder_grant(desktop.database, laptop.id, { domain: "commands", scope: "find", level: "use" });
    expect(await asked(laptop, desktop, "share_text", { text: "not here" })).toMatchObject({ state: "refused" });
    expect(await asked(laptop, desktop, "share_link", { url: "https://example.org/" })).toMatchObject({ state: "refused" });
    expect(desktop.computer.done.filter((entry) => entry.startsWith("open") || entry.startsWith("clipboard"))).toEqual([]);
    expect(desktop.notices.filter((notice) => notice.kind === "file_received")).toEqual([]);
  });
});

// ── The saved commands table ─────────────────────────────────────────────────

describe("the saved commands table", () => {
  const names = (on: Device) => commands_feature.methods.list_commands(on.database).map((command) => command.name).sort();
  const versions = (on: Device) => (on.database.prepare("SELECT snapshot FROM command_versions").all() as { snapshot: string }[]).map((row) => row.snapshot);

  test("at Standard no saved command or its history is sent, and one written there is refused", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    commands_feature.methods.save_command(desktop.database, { name: "Lock screen", command: "loginctl lock-session" });
    commands_feature.methods.save_command(laptop.database, { name: "Planted", command: "echo planted" });
    await settle(laptop, desktop);
    expect(names(laptop)).toEqual(["Planted"]);
    expect(names(desktop)).toEqual(["Lock screen"]);
    expect(versions(laptop).some((snapshot) => snapshot.includes("loginctl"))).toBe(false);
    expect(versions(desktop).some((snapshot) => snapshot.includes("planted"))).toBe(false);
  });

  test("granted Data run, they sync both ways; at View they arrive but a change from there is refused", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    set_holder_grant(desktop.database, laptop.id, { domain: "data", scope: "run", level: "use" });
    set_holder_grant(laptop.database, desktop.id, { domain: "data", scope: "run", level: "use" });
    commands_feature.methods.save_command(desktop.database, { name: "Lock screen", command: "loginctl lock-session" });
    commands_feature.methods.save_command(laptop.database, { name: "Start backup", command: "systemctl --user start backup" });
    await settle(laptop, desktop);
    expect(names(laptop)).toEqual(["Lock screen", "Start backup"]);
    expect(names(desktop)).toEqual(["Lock screen", "Start backup"]);

    const network2 = new Network();
    const phone = await device(network2, "Phone");
    const server = await device(network2, "Server");
    await linked(server, phone);
    // The phone takes run from the server, which lets the phone only see it.
    set_holder_grant(server.database, phone.id, { domain: "data", scope: "run", level: "view" });
    set_holder_grant(phone.database, server.id, { domain: "data", scope: "run", level: "use" });
    commands_feature.methods.save_command(server.database, { name: "Lock screen", command: "loginctl lock-session" });
    commands_feature.methods.save_command(phone.database, { name: "Planted", command: "echo planted" });
    await settle(phone, server);
    expect(names(phone)).toEqual(["Lock screen", "Planted"]);
    expect(names(server)).toEqual(["Lock screen"]);
  });
});

// ── What a device does for another ───────────────────────────────────────────

// A phone's row as its own daemon would write it, brought to the laptop and followed there.
async function told(phone: Device, laptop: Device, plugin: string, scope: string, values: Record<string, unknown>): Promise<void> {
  write_own_status(phone.database, phone.id, plugin, scope, values);
  await settle(phone, laptop);
  await laptop.control.follow_devices();
}

async function phone_and_laptop(): Promise<{ phone: Device; laptop: Device }> {
  const network = new Network();
  const laptop = await device(network, "Laptop");
  const phone = await device(network, "Pocket");
  await linked(phone, laptop);
  set_holder_grant(phone.database, laptop.id, { domain: "data", scope: "calls", level: "view" });
  await phone.control.device_status.refresh();
  await settle(phone, laptop);
  return { phone, laptop };
}

const of_kind = (on: Device, kind: string) => on.notices.filter((notice) => notice.kind === kind).map(({ title, body }) => [title, body]);

describe("a linked device's low battery", () => {
  test("is warned of once at the level chosen, taken back while it charges, and told again after", async () => {
    const { phone, laptop } = await phone_and_laptop();
    const battery = (charge: number, is_charging = false) => told(phone, laptop, "battery", "status", { charge, is_charging });
    await battery(9);
    expect(of_kind(laptop, "battery_low")).toEqual([]);
    write_setting(laptop.database, "battery_warnings", { [phone.id]: 15 });
    await battery(16);
    await battery(15);
    await battery(14);
    expect(of_kind(laptop, "battery_low")).toEqual([["Pocket's battery is low", "15% left."]]);
    await battery(14, true);
    expect(laptop.withdrawn).toContain(`battery:${phone.id}`);
    await battery(12);
    expect(of_kind(laptop, "battery_low")).toHaveLength(2);
  });
});

describe("a linked phone's calls", () => {
  const call = (state: "ringing" | "talking", name: string | null = null) => ({ call: { state, number: "+1 555 0100", name, since: Date.now() } });

  test("are told of as they ring, taken back once answered, and missed ones told of", async () => {
    const { phone, laptop } = await phone_and_laptop();
    await told(phone, laptop, "telephony", "calls", { access: true, "missed:1": { number: "5", name: null, at: Date.now() - 86_400_000 }, ...call("ringing", "Ada Example") });
    expect(of_kind(laptop, "call")).toEqual([["Ada Example is calling", "On Pocket."]]);
    await told(phone, laptop, "telephony", "calls", { access: true, ...call("talking", "Ada Example") });
    expect(laptop.withdrawn).toContain(`call:${phone.id}`);
    await told(phone, laptop, "telephony", "calls", { access: true, "missed:2": { number: "+1 555 0101", name: null, at: Date.now() } });
    expect(of_kind(laptop, "call").at(-1)).toEqual(["Missed call from +1 555 0101", "On Pocket."]);
    await laptop.control.follow_devices();
    expect(of_kind(laptop, "call")).toHaveLength(2);
  });

  test("leave the computer as it is until chosen, then pause what plays and lower the speakers until they end", async () => {
    const { phone, laptop } = await phone_and_laptop();
    await told(phone, laptop, "telephony", "calls", { access: true, ...call("ringing") });
    expect(laptop.computer.done).toEqual([]);
    write_setting(laptop.database, "call_pause_devices", [phone.id]);
    write_setting(laptop.database, "call_lower_devices", [phone.id]);
    await laptop.control.follow_devices();
    await told(phone, laptop, "telephony", "calls", { access: true, ...call("talking") });
    expect(laptop.computer.done).toEqual(["media music Pause", "sink speakers volume 9830"]);
    await told(phone, laptop, "telephony", "calls", { access: true });
    expect(laptop.computer.done.slice(2)).toEqual(["media music Play", "sink speakers volume 40000"]);
  });

  test("put back only what the user left as it was", async () => {
    const { phone, laptop } = await phone_and_laptop();
    write_setting(laptop.database, "call_pause_devices", [phone.id]);
    write_setting(laptop.database, "call_lower_devices", [phone.id]);
    await told(phone, laptop, "telephony", "calls", { access: true, ...call("talking") });
    await laptop.computer.media.act("music", "Play");
    await laptop.computer.volume.set_volume("speakers", 20_000);
    const before = laptop.computer.done.length;
    await told(phone, laptop, "telephony", "calls", { access: true });
    expect(laptop.computer.done.slice(before)).toEqual([]);
  });

  test("never reach a device not granted them", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const phone = await device(network, "Pocket");
    await linked(phone, laptop);
    await told(phone, laptop, "telephony", "calls", { access: true, ...call("ringing") });
    await told(phone, laptop, "sms", "messages", { "message:1": { conversation: "1", body: "secret", at: 1, is_sent: false } });
    await told(phone, laptop, "contacts", "contacts", { "contact:1": { name: "Ada Example", numbers: ["1"] } });
    expect(Object.keys(rows_about(laptop, phone)).filter((key) => /^(telephony|sms|contacts)/.test(key))).toEqual([]);
    expect(of_kind(laptop, "call")).toEqual([]);
  });
});

describe("the clipboard between computers", () => {
  // Past the clipboard's next look, and the sync that carries what it asked.
  async function looked(...devices: Device[]): Promise<void> {
    await new Promise((done) => setTimeout(done, clipboard_every_ms + 100));
    await settle(...devices);
  }

  test("goes only to the devices chosen, not back, and not when a password manager marked it", async () => {
    const network = new Network();
    const laptop = await device(network, "Laptop");
    const desktop = await device(network, "Desktop");
    await linked(desktop, laptop);
    laptop.computer.state.clipboard = "before";
    await looked(laptop, desktop);
    expect(desktop.computer.state.clipboard).toBe("");

    write_setting(laptop.database, "clipboard_devices", [desktop.id]);
    write_setting(desktop.database, "clipboard_devices", [laptop.id]);
    await looked(laptop, desktop);
    expect(desktop.computer.state.clipboard).toBe("");
    laptop.computer.state.clipboard = "a line";
    await looked(laptop, desktop);
    expect(desktop.computer.state.clipboard).toBe("a line");
    await looked(laptop, desktop);
    expect(laptop.computer.done).toEqual([]);

    laptop.computer.state.clipboard_is_secret = true;
    laptop.computer.state.clipboard = "a password";
    await looked(laptop, desktop);
    expect(desktop.computer.state.clipboard).toBe("a line");
  }, 15_000);
});
