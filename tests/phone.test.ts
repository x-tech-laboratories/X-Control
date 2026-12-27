// X-Control's daemon on an Android phone: the Android services against a pretend bridge to Java, the phone's core
// writing its rows and answering commands through them, and the phone's start-up leaving every computer-only part out.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

import type { PhoneBridge } from "@x-tech-laboratories/x-app/phone_bridge";
import { afterEach, describe, expect, test } from "vitest";

import { app } from "../src/app.ts";
import { start_control, type Control } from "../src/server/control.ts";
import { this_device_table } from "../src/server/device_status.ts";
import { phone_plugins } from "../src/server/phone.ts";
import { android_phone, permission_event, phone_handlers } from "../src/server/system/android_phone.ts";
import { media_handlers, notice_events, notice_handlers, notice_id } from "../src/server/system/android_notices.ts";
import { android_events, android_handlers, android_services, media_sink } from "../src/server/system/android.ts";
import { device_status_feature } from "../src/shared/device_status/store.ts";
import type { Notice } from "../src/shared/notices.ts";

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
  const state = { charge: 50, is_charging: false, volume: 7, muted: false, clipboard: "", allowed: true, notices: [] as Record<string, unknown>[], players: [] as Record<string, unknown>[], permissions: "not_asked", lock_allowed: false, call: null as Record<string, unknown> | null, messages: [] as Record<string, unknown>[] };
  // As Java refuses what the user has not granted.
  const granted = <Result>(answer: () => Result): Result => {
    if (state.permissions !== "granted") throw new Error("Permission Denial");
    return answer();
  };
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
    [android_handlers.clipboard_read]: () => "from the phone",
    [phone_handlers.permission_state]: (args) => Object.fromEntries((args.names as string[]).map((name) => [name, state.permissions])),
    [phone_handlers.calls_read]: () => granted(() => ({ call: state.call, missed: [{ id: 4, number: "+15550101", name: null, at: 1_700_000_000_000 }] })),
    [phone_handlers.calls_watch]: () => granted(() => true),
    [phone_handlers.calls_silence]: () => granted(() => true),
    [phone_handlers.sims_read]: () => [{ slot: 0, carrier: "Example Mobile", signal: 3 }],
    [phone_handlers.messages_list]: () => granted(() => state.messages),
    [phone_handlers.messages_watch]: () => granted(() => true),
    [phone_handlers.messages_send]: () => granted(() => true),
    [phone_handlers.contacts_list]: () => granted(() => [{ id: 9, name: "Ada Example", numbers: ["+1 555 0100", "+1 555 0100"] }]),
    [phone_handlers.contacts_watch]: () => granted(() => true),
    [phone_handlers.lock_read]: () => ({ locked: false, allowed: state.lock_allowed }),
    [phone_handlers.lock_watch]: () => true,
    [phone_handlers.lock_now]: () => true,
    [phone_handlers.share_show]: () => true,
    [notice_handlers.access]: () => state.allowed,
    [notice_handlers.list]: () => (state.allowed ? state.notices : []),
    [notice_handlers.dismiss]: () => true,
    [notice_handlers.act]: () => true,
    [notice_handlers.reply]: () => true,
    [notice_handlers.open_access]: () => true,
    [notice_handlers.open_app_info]: () => true,
    [media_handlers.list]: () => (state.allowed ? state.players : []),
    [media_handlers.watch]: () => true,
    [media_handlers.act]: () => true,
    [media_handlers.set_position]: () => true,
    [media_handlers.set_volume]: () => true,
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
    expect(phone.calls).toEqual([
      { name: "battery.read", args: {} },
      { name: "connectivity.read", args: {} },
      { name: "clipboard.write", args: { text: "hello" } },
      { name: "volume.media", args: {} },
      { name: "volume.set_media", args: { volume: 9 } },
      { name: "volume.set_media_muted", args: { muted: true } },
      { name: "ring.start", args: {} },
    ]);
  });

  test("a speaker other than the media stream is refused without calling Java", async () => {
    const phone = full_phone();
    const system = android_services(phone.bridge, quiet);
    await expect(system.volume.set_volume("headphones", 3)).rejects.toThrow("no speaker headphones");
    expect(phone.calls).toEqual([]);
  });

  test("missing handlers answer as a device without that part, and what is copied is never followed", async () => {
    const phone = fake_bridge();
    const system = android_services(phone.bridge, quiet);
    expect(await system.battery()).toBeNull();
    expect(await system.volume.list_sinks()).toEqual([]);
    expect(system.clipboard.can_follow).toBe(false);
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

const running: Control[] = [];

afterEach(async () => {
  for (const control of running.splice(0)) await control.stop();
});

async function phone_core(phone: ReturnType<typeof fake_bridge>) {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  app.open_store(database);
  let writes = 0;
  const notices: Notice[] = [];
  const control = await start_control({
    plugins: phone_plugins,
    notify: (notice) => void notices.push(notice),
    withdraw: () => undefined,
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
  return { control, rows, notices, writes: () => writes };
}

const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 20));

describe("the phone's core", () => {
  test("runs only the phone's plugins", async () => {
    const { control } = await phone_core(full_phone());
    expect(control.plugins.list().map((status) => status.manifest.id).sort()).toEqual(["battery", "clipboard", "connectivity_report", "contacts", "findmyphone", "lock", "mpris", "notification", "ping", "share", "sms", "systemvolume", "telephony"]);
    expect(phone_plugins).toHaveLength(13);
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
    const { control, notices } = await phone_core(phone);
    const from = { id: "laptop-1", name: "Laptop" };
    await control.device_status.run_feature_command("send_ping", { message: "Hi" }, from);
    await control.device_status.run_feature_command("ring", {}, from);
    await control.device_status.run_feature_command("set_clipboard", { text: "copied" }, from);
    await control.device_status.run_feature_command("speaker_set_volume", { sink: media_sink, volume: 40 }, from);
    // Notices go through X-App's host, which shows them on Android, never through X-Control's own Java.
    expect(phone.named("notice.show")).toEqual([]);
    expect(notices.map(({ key, title, body, urgency }) => ({ key, title, body, urgency }))).toEqual([
      { key: "ping:laptop-1", title: "Ping from Laptop", body: "Hi", urgency: undefined },
      { key: "find_my_device", title: "Here I am", body: "Another of your devices is looking for this one.", urgency: "critical" },
    ]);
    expect(phone.named("ring.start")).toHaveLength(1);
    expect(phone.state.clipboard).toBe("copied");
    // The volume is kept within the phone's own steps.
    expect(phone.named("volume.set_media").map((call) => call.args)).toEqual([{ volume: 15 }]);
  });
});

// ── Notifications and media ──────────────────────────────────────────────────

const chat = { key: "0|org.example.chat|7|null|10200", app: "Example Chat", title: "Lunch?", body: "At noon", at: 1_700_000_000_000, actions: ["Mark as read", "Mute until tomorrow morning at eight o'clock sharp"], can_reply: true };
const chat_row = `notification.notice:${notice_id(chat.key)}`;
const music = { name: "Example Music", title: "Song", artist: "Artist", album: "Album", is_playing: true, position: 5000, rate: 1.5, length: 200_000, volume: 40, can_play: true, can_pause: true, can_go_next: true, can_go_previous: false, can_seek: true };
const from = { id: "laptop-1", name: "Laptop" };

describe("the phone's notifications", () => {
  test("those shown already are rows after the start, a new one at once, and one that closes goes", async () => {
    const phone = full_phone();
    phone.state.notices = [chat];
    const { rows } = await phone_core(phone);
    expect(rows()[chat_row]).toEqual({ app: "Example Chat", title: "Lunch?", body: "At noon", at: chat.at, actions: ["Mark as read", "Mute until tomorrow morning at eight o'…"], can_reply: true });
    expect(rows()["notification.access"]).toBe(true);
    const mail = { ...chat, key: "0|org.example.mail|1|null|10201", app: "Example Mail", actions: [], can_reply: false };
    phone.emit(notice_events.shown, mail);
    // X-Control's own is left out by its name too.
    phone.emit(notice_events.shown, { ...chat, key: "own", app: "X-Control" });
    await settle();
    expect(Object.keys(rows()).filter((key) => key.startsWith("notification.notice:")).sort()).toEqual([chat_row, `notification.notice:${notice_id(mail.key)}`].sort());
    phone.emit(notice_events.closed, { key: chat.key });
    await settle();
    expect(rows()[chat_row]).toBeUndefined();
  });

  test("one shown again with the same words writes nothing, and an app left out by a name with spaces is not reported", async () => {
    const phone = full_phone();
    phone.state.notices = [chat];
    const { control, rows, writes } = await phone_core(phone);
    const before = writes();
    phone.emit(notice_events.shown, { ...chat, at: chat.at + 60_000 });
    await settle();
    expect(writes()).toBe(before);
    expect(rows()[chat_row]).toMatchObject({ at: chat.at });
    await control.plugins.set_settings("notification", { skip_apps: "Example Mail, Other" });
    phone.emit(notice_events.shown, { ...chat, key: "mail", app: "Example Mail" });
    await settle();
    expect(rows()[`notification.notice:${notice_id("mail")}`]).toBeUndefined();
  });

  test("dismissing, pressing a button and replying reach Java by Android's own key and the button's whole label", async () => {
    const phone = full_phone();
    phone.state.notices = [chat];
    const { control } = await phone_core(phone);
    const id = notice_id(chat.key);
    const run = control.device_status.run_feature_command;
    await run("notification_act", { id, action: "Mute until tomorrow morning at eight o'…" }, from);
    await run("notification_reply", { id, text: "Yes" }, from);
    expect(phone.named(notice_handlers.act).map((call) => call.args)).toEqual([{ key: chat.key, action: chat.actions[1] }]);
    expect(phone.named(notice_handlers.reply).map((call) => call.args)).toEqual([{ key: chat.key, text: "Yes" }]);
    await expect(run("notification_act", { id, action: "Delete" }, from)).rejects.toThrow("no button Delete");
    await expect(run("notification_reply", { id, text: "" }, from)).rejects.toThrow("text is needed");
    await expect(run("notification_act", { id: 1, action: "Mark as read" }, from)).rejects.toThrow("no such notification");
    await run("notification_dismiss", { id }, from);
    expect(phone.named(notice_handlers.dismiss).map((call) => call.args)).toEqual([{ key: chat.key }]);
  });

  test("without notification access the rows say so and hold nothing, and allowing it fills them at once", async () => {
    const phone = full_phone();
    phone.state.allowed = false;
    phone.state.notices = [chat];
    phone.state.players = [music];
    const { rows } = await phone_core(phone);
    expect(rows()).toMatchObject({ "notification.access": false, "mpris.access": false });
    expect(rows()[chat_row]).toBeUndefined();
    phone.state.allowed = true;
    phone.emit(notice_events.access_changed);
    await settle();
    expect(rows()).toMatchObject({ "notification.access": true, "mpris.access": true, [chat_row]: { title: "Lunch?" }, "mpris.player:Example Music": { title: "Song" } });
    phone.state.allowed = false;
    phone.emit(notice_events.access_changed);
    await settle();
    expect(rows()[chat_row]).toBeUndefined();
    expect(rows()["mpris.player:Example Music"]).toBeUndefined();
  });

  test("only the phone's own page opens Android's settings", async () => {
    const phone = full_phone();
    const { control } = await phone_core(phone);
    const { methods, elsewhere } = this_device_table(control.device_status, () => from, android_services(phone.bridge, quiet));
    await methods.open_access_setting("notification_access");
    await methods.open_access_setting("app_info");
    expect(phone.calls.filter((call) => call.name.startsWith("notices.open")).map((call) => call.name)).toEqual([notice_handlers.open_access, notice_handlers.open_app_info]);
    await expect(elsewhere.open_access_setting("app_info")).rejects.toThrow("Only the page on the phone itself");
    expect(await methods.read_clipboard()).toBe("from the phone");
    await expect(elsewhere.read_clipboard()).rejects.toThrow("Only the page on the device itself");
    const { notice_access: _, ...computer } = android_services(phone.bridge, quiet);
    await expect(this_device_table(control.device_status, () => from, computer).methods.open_access_setting("app_info")).rejects.toThrow("needs no such access");
  });
});

describe("the phone's media players", () => {
  test("each is a row with its own speed, written again on a change and not as it plays", async () => {
    const phone = full_phone();
    phone.state.players = [music];
    const { rows, writes } = await phone_core(phone);
    expect(rows()["mpris.player:Example Music"]).toMatchObject({ title: "Song", artist: "Artist", is_playing: true, length: 200_000, volume: 40, can_go_previous: false, position: { ms: 5000, rate: 1.5 } });
    const before = writes();
    phone.emit(android_events.media);
    await settle();
    expect(writes()).toBe(before);
    phone.state.players = [{ ...music, title: "Next song", position: 0 }];
    phone.emit(android_events.media);
    await settle();
    expect(rows()["mpris.player:Example Music"]).toMatchObject({ title: "Next song" });
    expect(phone.named(media_handlers.watch)).toHaveLength(1);
  });

  test("the media commands reach Java", async () => {
    const phone = full_phone();
    phone.state.players = [music];
    const { control } = await phone_core(phone);
    const run = control.device_status.run_feature_command;
    const player = music.name;
    await run("media_play_pause", { player }, from);
    await run("media_next", { player }, from);
    await run("media_set_position", { player, position: 90_000 }, from);
    await run("media_set_volume", { player, volume: 25 }, from);
    expect(phone.named(media_handlers.act).map((call) => call.args)).toEqual([{ player, action: "PlayPause" }, { player, action: "Next" }]);
    expect(phone.named(media_handlers.set_position).map((call) => call.args)).toEqual([{ player, position: 90_000 }]);
    expect(phone.named(media_handlers.set_volume).map((call) => call.args)).toEqual([{ player, volume: 25 }]);
  });
});

// ── Calls, messages, contacts and the lock ───────────────────────────────────

describe("the phone's calls, messages and contacts", () => {
  const offered = (rows: () => Record<string, unknown>) => rows()["device.commands"] as string[];

  test("report only that they are not allowed until the user grants them, and offer no command", async () => {
    const { rows } = await phone_core(full_phone());
    expect(rows()).toMatchObject({ "telephony.access": false, "sms.access": false, "contacts.access": false, "lock.access": false, "lock.locked": false });
    for (const command of ["silence_ringer", "send_message", "lock_session"]) expect(offered(rows)).not.toContain(command);
  });

  test("appear at once when granted, and follow what Android tells of", async () => {
    const phone = full_phone();
    const { rows } = await phone_core(phone);
    phone.state.permissions = "granted";
    phone.state.messages = [{ id: 21, thread: 3, number: "+1 (555) 0100-000", body: "See you", at: 2, sent: false, read: false }, { id: 20, thread: 3, number: "15550100000", body: "At noon?", at: 1, sent: true, read: true }];
    phone.emit(permission_event, {});
    await settle();
    expect(rows()).toMatchObject({
      "telephony.missed:4": { number: "+15550101", name: null, at: 1_700_000_000_000 },
      "sms.conversation:3": { numbers: ["+1 (555) 0100-000"], unread: 1 },
      "sms.message:21": { conversation: "3", body: "See you", at: 2, is_sent: false },
      "contacts.contact:9": { name: "Ada Example", numbers: ["+1 555 0100"] },
    });
    expect(offered(rows)).toEqual(expect.arrayContaining(["silence_ringer", "send_message"]));

    phone.state.call = { state: "ringing", number: "+15550100", name: "Ada Example", since: 5 };
    phone.emit(android_events.calls);
    await settle();
    expect(rows()["telephony.call"]).toEqual({ state: "ringing", number: "+15550100", name: "Ada Example", since: 5 });
    phone.state.call = null;
    phone.emit(android_events.calls);
    await settle();
    expect(rows()["telephony.call"]).toBeUndefined();
  });

  test("messages are read from Android again only once they changed", async () => {
    const phone = full_phone();
    phone.state.permissions = "granted";
    const { control } = await phone_core(phone);
    const before = phone.named(phone_handlers.messages_list).length;
    await control.device_status.refresh();
    expect(phone.named(phone_handlers.messages_list)).toHaveLength(before);
    phone.emit(android_events.messages);
    await settle();
    expect(phone.named(phone_handlers.messages_list)).toHaveLength(before + 1);
  });

  test("a message goes out through the phone, but not to what is no number or when it is too long", async () => {
    const phone = full_phone();
    phone.state.permissions = "granted";
    const { control } = await phone_core(phone);
    await control.device_status.run_feature_command("send_message", { number: "+1 555 0100", text: "On my way" }, from);
    expect(phone.named(phone_handlers.messages_send).map((call) => call.args)).toEqual([{ number: "+1 555 0100", text: "On my way" }]);
    await expect(control.device_status.run_feature_command("send_message", { number: "Ada", text: "Hi" }, from)).rejects.toThrow("one phone number");
    await expect(control.device_status.run_feature_command("send_message", { number: "555", text: "x".repeat(2000) }, from)).rejects.toThrow("at most 1500");
  });

  test("a phone names its SIMs, and none where Java knows none", async () => {
    const { rows } = await phone_core(full_phone());
    expect(rows()["connectivity_report.sim:0"]).toEqual({ carrier: "Example Mobile", signal: 3 });
    const bare = android_phone(fake_bridge().bridge);
    expect(await bare.sims()).toEqual([]);
    await expect(bare.messages.is_allowed()).rejects.toThrow("no handler");
  });
});

describe("the phone's lock and what is shared with it", () => {
  test("locks once its user allowed it", async () => {
    const phone = full_phone();
    const { control, rows } = await phone_core(phone);
    phone.state.lock_allowed = true;
    phone.emit(android_events.lock);
    await settle();
    expect(rows()["lock.access"]).toBe(true);
    expect(rows()["device.commands"]).toContain("lock_session");
    await control.device_status.run_feature_command("lock_session", {}, from);
    expect(phone.named(phone_handlers.lock_now)).toHaveLength(1);
  });

  test("a link and text wait in a notification rather than opening or being copied", async () => {
    const phone = full_phone();
    const { control } = await phone_core(phone);
    await control.device_status.run_feature_command("share_link", { url: "https://example.org/" }, from);
    await control.device_status.run_feature_command("share_text", { text: "the garden key" }, from);
    await expect(control.device_status.run_feature_command("share_link", { url: "intent://x" }, from)).rejects.toThrow("Only http and https");
    expect(phone.named(phone_handlers.share_show).map(({ args }) => [args.title, args.text, args.link])).toEqual([["Laptop shared a link", "https://example.org/", true], ["Laptop shared text", "the garden key", false]]);
    expect(phone.state.clipboard).toBe("");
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

  test("reaches none of the Linux services or the plugins only a computer runs", () => {
    expect(relative).toContain("src/server/phone.ts");
    expect(relative).toContain("src/server/system/android.ts");
    expect(relative.filter((file) => /^src\/server\/services\.ts$|^src\/server\/plugins\/bundled\.ts$|^src\/server\/system\/(linux|sample)/.test(file))).toEqual([]);
    expect([...graph.packages]).not.toContain("fastify");
  });
});
