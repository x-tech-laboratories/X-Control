// X-Control's daemon on an Android phone: the Android services against a pretend bridge to Java, the phone's core
// writing its rows and answering commands through them, and the phone's start-up leaving every computer-only part out.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

import type { PhoneBridge } from "@x-tech-laboratories/x-app/phone_bridge";
import { afterEach, describe, expect, test } from "vitest";

import { app } from "../src/app.ts";
import { phone_plugins, phone_tables, start_phone_control, type PhoneControl } from "../src/server/phone.ts";
import { android_events, android_handlers, android_services, media_sink } from "../src/server/system/android.ts";
import { device_status_feature } from "../src/shared/device_status/store.ts";

// ── Pretend bridge ───────────────────────────────────────────────────────────

type Handler = (args: Record<string, unknown>) => unknown;

// Answers calls from the handlers given, as Java's DaemonBridge would, refusing any it has not got.
function fake_bridge(handlers: Record<string, Handler> = {}) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const listeners = new Map<string, Set<(data: unknown) => void>>();
  const bridge: PhoneBridge = {
    call: async <T>(name: string, args: Record<string, unknown> = {}) => {
      calls.push({ name, args });
      const handler = handlers[name];
      if (!handler) throw new Error(`no handler named ${name}`);
      return (await handler(args)) as T;
    },
    on: (event, listener) => {
      let kept = listeners.get(event);
      if (!kept) listeners.set(event, (kept = new Set()));
      kept.add(listener);
      return () => void kept.delete(listener);
    },
    close: () => undefined,
  };
  const emit = (event: string, data: unknown = null): void => listeners.get(event)?.forEach((listener) => listener(data));
  const named = (name: string) => calls.filter((call) => call.name === name);
  return { bridge, calls, emit, named };
}

// A phone whose Java answers every handler X-Control registers.
function full_phone() {
  const state = { charge: 50, is_charging: false, volume: 7, muted: false, clipboard: "" };
  const handlers: Record<string, Handler> = {
    [android_handlers.battery_read]: () => ({ charge: state.charge, is_charging: state.is_charging }),
    [android_handlers.battery_watch]: () => true,
    [android_handlers.connectivity_read]: () => ({ online: true, network: "wifi", wifi_network: null }),
    [android_handlers.connectivity_watch]: () => true,
    [android_handlers.ring_start]: () => true,
    [android_handlers.clipboard_write]: (args) => void (state.clipboard = String(args.text)),
    [android_handlers.volume_read]: () => ({ volume: state.volume, max_volume: 15, muted: state.muted }),
    [android_handlers.volume_set]: (args) => void (state.volume = Number(args.volume)),
    [android_handlers.volume_set_muted]: (args) => void (state.muted = args.muted === true),
    [android_handlers.notice_show]: () => true,
    [android_handlers.notice_cancel]: () => true,
  };
  return { ...fake_bridge(handlers), state };
}

const quiet = (): void => undefined;

// ── Android services ─────────────────────────────────────────────────────────

describe("Android services", () => {
  test("each service calls its Java handler by name with its arguments", async () => {
    const phone = full_phone();
    const system = android_services(phone.bridge, quiet);
    expect(await system.battery()).toEqual({ charge: 50, is_charging: false });
    expect(await system.connectivity!()).toEqual({ online: true, network: "wifi", wifi_network: null });
    await system.clipboard.write("hello");
    expect(await system.volume.list_sinks()).toEqual([{ name: media_sink, description: "Media", volume: 7, max_volume: 15, muted: false, is_default: true }]);
    await system.volume.set_volume(media_sink, 9.4);
    await system.volume.set_muted(media_sink, true);
    await system.ring();
    await system.show_notice({ kind: "ping", key: "ping:a", title: "Ping from Laptop", body: "Hi" });
    await system.withdraw_notice("ping:a");
    expect(phone.calls).toEqual([
      { name: "battery.read", args: {} },
      { name: "connectivity.read", args: {} },
      { name: "clipboard.write", args: { text: "hello" } },
      { name: "volume.media", args: {} },
      { name: "volume.set_media", args: { volume: 9 } },
      { name: "volume.set_media_muted", args: { muted: true } },
      { name: "ring.start", args: {} },
      { name: "notice.show", args: { key: "ping:a", title: "Ping from Laptop", body: "Hi", urgency: "normal" } },
      { name: "notice.cancel", args: { key: "ping:a" } },
    ]);
  });

  test("a speaker other than the media stream is refused without calling Java", async () => {
    const phone = full_phone();
    const system = android_services(phone.bridge, quiet);
    await expect(system.volume.set_volume("headphones", 3)).rejects.toThrow("no speaker headphones");
    expect(phone.calls).toEqual([]);
  });

  test("missing handlers answer as a device without that part, and the clipboard is never read", async () => {
    const phone = fake_bridge();
    const system = android_services(phone.bridge, quiet);
    expect(await system.battery()).toBeNull();
    expect(await system.volume.list_sinks()).toEqual([]);
    expect(await system.clipboard.read()).toBeNull();
    await expect(system.connectivity!()).rejects.toThrow("no handler named connectivity.read");
    await expect(system.run_shell("ls")).rejects.toThrow("not offered on Android");
    expect(phone.calls.map((call) => call.name)).toEqual(["battery.read", "volume.media", "connectivity.read"]);
  });

  test("watching asks Java once and hears each event", async () => {
    const phone = full_phone();
    const system = android_services(phone.bridge, quiet);
    let heard = 0;
    const stop = system.watch!("battery", () => heard++);
    system.watch!("battery", () => undefined);
    phone.emit(android_events.battery);
    stop();
    phone.emit(android_events.battery);
    expect(heard).toBe(1);
    expect(phone.named("battery.watch")).toHaveLength(1);
  });
});

// ── The phone's core ─────────────────────────────────────────────────────────

const running: PhoneControl[] = [];

afterEach(async () => {
  for (const control of running.splice(0)) await control.stop();
});

async function phone_core(phone: ReturnType<typeof fake_bridge>) {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  app.open_store(database);
  let writes = 0;
  const control = await start_phone_control({
    database: () => database,
    system: android_services(phone.bridge, quiet),
    device_id: () => "phone-1",
    on_change: () => undefined,
    wrote: () => void writes++,
    // Only the start, changes and commands write in these tests, never the minute's read.
    status_every_ms: 3_600_000,
    log: quiet,
  });
  running.push(control);
  const rows = () => Object.fromEntries(device_status_feature.methods.list_device_status(database).map((row) => [`${row.plugin}.${row.key}`, row.value]));
  return { control, rows, writes: () => writes };
}

const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 20));

describe("the phone's core", () => {
  test("runs only the phone's plugins", async () => {
    const { control } = await phone_core(full_phone());
    expect(control.plugins.list().map((status) => status.manifest.id).sort()).toEqual(["battery", "clipboard", "connectivity_report", "findmyphone", "ping", "systemvolume"]);
    expect(phone_plugins).toHaveLength(6);
  });

  test("writes the battery, network and volume rows at the start", async () => {
    const { rows } = await phone_core(full_phone());
    expect(rows()).toMatchObject({ "battery.charge": 50, "battery.is_charging": false, "connectivity_report.online": true, "connectivity_report.network": "wifi", "connectivity_report.wifi_network": null, [`systemvolume.sink:${media_sink}`]: { description: "Media", volume: 7, max_volume: 15, muted: false, is_default: true } });
  });

  test("a battery event from Java updates the row at once", async () => {
    const phone = full_phone();
    const { rows } = await phone_core(phone);
    phone.state.charge = 21;
    phone.state.is_charging = true;
    phone.emit(android_events.battery, { charge: 21, is_charging: true });
    await settle();
    expect(rows()).toMatchObject({ "battery.charge": 21, "battery.is_charging": true });
  });

  test("a phone whose Java has none of X-Control's handlers starts and offers no rows", async () => {
    const { rows, control } = await phone_core(fake_bridge());
    const written = rows();
    expect(Object.keys(written).filter((key) => !key.startsWith("device."))).toEqual([]);
    expect(control.plugins.list().every((status) => status.state === "running")).toBe(true);
  });

  test("other devices' commands reach Java", async () => {
    const phone = full_phone();
    const { control } = await phone_core(phone);
    const from = { id: "laptop-1", name: "Laptop" };
    await control.device_status.run_feature_command("send_ping", { message: "Hi" }, from);
    await control.device_status.run_feature_command("ring", {}, from);
    await control.device_status.run_feature_command("set_clipboard", { text: "copied" }, from);
    await control.device_status.run_feature_command("speaker_set_volume", { sink: media_sink, volume: 40 }, from);
    expect(phone.named("notice.show").map((call) => call.args)).toEqual([
      { key: "ping:laptop-1", title: "Ping from Laptop", body: "Hi", urgency: "normal" },
      { key: "find_my_device", title: "Here I am", body: "Another of your devices is looking for this one.", urgency: "critical" },
    ]);
    expect(phone.named("ring.start")).toHaveLength(1);
    expect(phone.state.clipboard).toBe("copied");
    // The volume is kept within the phone's own steps.
    expect(phone.named("volume.set_media").map((call) => call.args)).toEqual([{ volume: 15 }]);
  });
});

// ── Start-up ─────────────────────────────────────────────────────────────────

// Every file the phone's daemon entry reaches through its relative imports, and the packages those files import.
function import_graph(entry: string): { files: Set<string>; packages: Set<string> } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const visit = (file: string): void => {
    if (files.has(file)) return;
    files.add(file);
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(/^(?:import|export)\s(?!type\s)(?:[^;"]*?from\s+)?"([^"]+)"/gms)) {
      const target = match[1]!;
      if (target.startsWith(".")) visit(resolve(dirname(file), target));
      else packages.add(target.startsWith("@") ? target.split("/").slice(0, 2).join("/") : target.split("/")[0]!);
    }
  };
  visit(entry);
  return { files, packages };
}

describe("the phone's start-up", () => {
  const root = resolve(import.meta.dirname, "..");
  const graph = import_graph(join(root, "src/daemon/phone.ts"));
  const relative = [...graph.files].map((file) => file.slice(root.length + 1));

  test("reaches none of KDE Connect, System Bridge, Home Assistant or the Linux services", () => {
    expect(relative).toContain("src/server/phone.ts");
    expect(relative).toContain("src/server/system/android.ts");
    const computer_only = relative.filter((file) => /^src\/server\/(kdeconnect|system_bridge|home_assistant|computer)\/|^src\/server\/(control|services|notice_mirror)\.ts$|^src\/server\/system\/linux/.test(file));
    expect(computer_only).toEqual([]);
  });

  test("imports no MQTT, D-Bus, mDNS or WebSocket package of its own", () => {
    expect([...graph.packages].filter((name) => ["mqtt", "dbus-next", "bonjour-service", "ws", "fastify"].includes(name))).toEqual([]);
  });

  test("answers the computer's host tables as one with all of them off", async () => {
    const tables = phone_tables({ id: () => "phone-1", name: "X-Control on a phone" });
    expect(await tables.devices.get_this_device()).toMatchObject({ id: "phone-1", type: "phone", discovery: false, bluetooth: { state: "off" } });
    expect(await tables.devices.list_devices()).toEqual([]);
    await expect(tables.devices.pair_device("x")).rejects.toThrow("KDE Connect does not run on the phone");
    expect(await tables.computer.list_readings()).toEqual([]);
    expect((await tables.computer.get_home_assistant_status()).state).toBe("off");
    expect((await tables.system_bridge.get_system_bridge_status()).state).toBe("off");
  });
});
