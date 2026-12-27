// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import "@x-tech-laboratories/x-app/web/react/test_stubs";
import type { PageApi } from "@x-tech-laboratories/x-app/app/protocol";
import { Toasts } from "@x-tech-laboratories/x-app/web/react/toasts";
import { AppView } from "@x-tech-laboratories/x-app/app/web/app_page";
import { Dialogs } from "@x-tech-laboratories/x-app/web/react/dialog";

import type { StatusRow } from "../src/shared/device_status/store.ts";
import { set_page_api } from "../src/web/api.ts";
import { DeviceDetail } from "../src/web/devices/DeviceView.tsx";
import { DevicesView } from "../src/web/devices/DevicesView.tsx";
import { control_pages } from "../src/web/pages.tsx";
import { number_for } from "../src/web/devices/DeviceMessages.tsx";
import { SendPage } from "../src/web/devices/SendPage.tsx";
import { forget_page_plugins } from "../src/web/plugins.tsx";

const permissions = vi.hoisted(() => ({
  request_permissions: vi.fn(async (names: string[]) => Object.fromEntries(names.map((name) => [name, "denied_for_good"]))),
  open_app_settings: vi.fn(async () => true),
}));
vi.mock("@x-tech-laboratories/x-app/app/web/phone_permissions", () => permissions);

// ── Setup ────────────────────────────────────────────────────────────────────

const desktop = "d".repeat(64);
const me = "e".repeat(64);

function row(plugin: string, key: string, value: unknown, scope = "status", device = desktop): StatusRow {
  return { device, plugin, key, scope, value, changed_at: 1 };
}

function use_page(rows: StatusRow[], answer: { state: string; reason?: string } = { state: "done" }, allows: { template: null; grants: Record<string, unknown>[] } | null = null, peers: Record<string, unknown>[] = [{ name: "Desktop", kind: "computer", state: "idle" }], host: "desktop" | "android" = "desktop") {
  const device = {
    get_sync_status: vi.fn(async () => ({ state: "idle", device: me, name: "Laptop", kind: "computer", addresses: [], peers: peers.map((peer) => ({ device: desktop, addresses: [], last_synced_at: "", error: "", ...peer })), last_synced_at: "", pending_changes: 0, error: "" })),
    ask_device: vi.fn(async (to: string, command: string) => ({ id: "r1", from_device: me, to_device: to, command, scope: "find", asked_at: 0, expires_at: 1, state: "waiting", answered_at: null })),
    get_request: vi.fn(async () => ({ id: "r1", from_device: me, to_device: desktop, command: "ring", scope: "find", asked_at: 0, expires_at: 1, answered_at: 1, ...answer })),
  };
  const calls = { get_settings: vi.fn(async () => ({ notification_mirrors: [] })), set_setting: vi.fn(async () => {}), list_device_status: vi.fn(async () => rows), list_device_permissions: vi.fn(async () => [{ device: desktop, listed: true, template: "standard", grants: [], allows_this_device: allows, followed: false, set_by: [] }]) };
  const own = { run_own_command: vi.fn(async () => undefined), open_access_setting: vi.fn(async () => undefined), read_clipboard: vi.fn(async () => "copied here") };
  set_page_api({ host, calls: calls as unknown as PageApi["calls"], tables: { this_device: own as unknown as NonNullable<PageApi["tables"]>[string] }, device: device as unknown as PageApi["device"], backups: null, on_change: () => () => {} });
  return Object.assign(device, { calls, own });
}

beforeEach(() => forget_page_plugins());
afterEach(() => {
  cleanup();
  location.hash = "";
});

// ── The Devices page ─────────────────────────────────────────────────────────

describe("the Devices page", () => {
  test("lists this device and each linked one as cards built the same way, each leading to its page", async () => {
    use_page([row("battery", "charge", 81), row("battery", "charge", 40, "status", me)], undefined, null, [{ name: "Desktop", kind: "computer", state: "idle" }, { device: "f".repeat(64), name: "Pocket", kind: "phone", state: "offline" }]);
    render(<DevicesView />);
    const card = async (name: string): Promise<HTMLElement> => (await screen.findByText(name)).closest("a")!;
    expect((await card("Laptop")).getAttribute("href")).toBe(`#/devices/${me}`);
    expect(within(await card("Laptop")).getByText("This device · Computer · Battery 40%")).toBeTruthy();
    expect(within(await card("Desktop")).getByText("Computer · Battery 81%")).toBeTruthy();
    expect(within(await card("Desktop")).getByText("Online")).toBeTruthy();
    expect(within(await card("Pocket")).getByText("Phone")).toBeTruthy();
    expect(within(await card("Pocket")).getByText("Offline")).toBeTruthy();
    expect(screen.queryByText("No other devices yet")).toBeNull();
    expect(document.body.textContent).not.toMatch(/KDE Connect|Valent/);
  });

  test("points to Sync in Settings while no other device is linked", async () => {
    use_page([], undefined, null, []);
    render(<DevicesView />);
    expect(await screen.findByText("Laptop")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Link one in Settings, under Sync" }).getAttribute("href")).toBe("#/settings");
  });

  test("says so when the window works on a daemon elsewhere", async () => {
    use_page([]);
    set_page_api({ host: "desktop", calls: {} as PageApi["calls"], device: null, backups: null, on_change: () => () => {} });
    render(<DevicesView />);
    expect(await screen.findByText("No devices to show from here")).toBeTruthy();
  });

  test("lists the devices in the sidebar, and older links to this device open its page", async () => {
    use_page([]);
    location.hash = "#/devices/this";
    render(<AppView pages={control_pages} />);
    expect(await screen.findByRole("treeitem", { name: "Laptop (this device)" })).toBeTruthy();
    expect(screen.getByRole("treeitem", { name: "Desktop" })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Laptop" })).toBeTruthy();
  });
});

// ── This device ──────────────────────────────────────────────────────────────

describe("this device's page", () => {
  test("is drawn from its own rows, runs commands here, and leaves out those only another device asks", async () => {
    const position = { at: Date.now(), ms: 0, rate: 0 };
    const device = use_page([
      row("battery", "charge", 40, "status", me),
      row("mpris", "player:music", { title: "Song", artist: "", album: "", is_playing: false, length: 0, volume: 70, can_seek: false, can_go_next: false, can_go_previous: false, position }, "media", me),
      row("notification", "notice:7", { app: "Mail", title: "Lunch?", body: "", at: Date.now(), actions: [] }, "notifications", me),
      row("device", "commands", ["send_ping", "ring", "set_clipboard", "share_text", "share_link", "media_play_pause", "notification_dismiss"], "", me),
    ]);
    render(<DeviceDetail id={me} />);
    expect(await screen.findByText("40%")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    await waitFor(() => expect(device.own.run_own_command).toHaveBeenCalledWith("media_play_pause", { player: "music" }));
    expect(device.ask_device).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Dismiss Lunch?" })).toBeTruthy();
    for (const name of ["Ping", "Ring", "Send", "Share", "Open"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Show its notifications here" })).toBeNull();
  });
});

// ── A linked device ──────────────────────────────────────────────────────────

describe("a linked device's page", () => {
  test("says so when no device has the id", async () => {
    use_page([]);
    render(<DeviceDetail id="gone" />);
    expect(await screen.findByText("No such device")).toBeTruthy();
  });

  test("toggles layout edit mode and resets the saved places", async () => {
    const key = `x-control-device-layout-${desktop}`;
    localStorage.setItem(key, JSON.stringify([{ id: "commands", x: 0, y: 0, w: 4, h: 3 }]));
    use_page([row("device", "commands", ["ring"], "")]);
    render(<DeviceDetail id={desktop} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit layout" }));
    expect(screen.getByRole("button", { name: "Move Commands" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset layout" }));
    expect(localStorage.getItem(key)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("button", { name: "Move Commands" })).toBeNull();
  });

  test("show each device's battery and network, and a button for each command it offers", async () => {
    const device = use_page([row("battery", "charge", 81), row("battery", "is_charging", true), row("connectivity_report", "online", true), row("connectivity_report", "wifi_network", "Home"), row("device", "commands", ["ring", "set_clipboard"], "")]);
    render(<DeviceDetail id={desktop} />);
    expect(await screen.findByText("Desktop")).toBeTruthy();
    expect(screen.getByText("81%, charging")).toBeTruthy();
    expect(screen.getByText("Online, on Home")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ping" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ring" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "ring", undefined, undefined));
    expect(screen.getByLabelText("Text for its clipboard")).toBeTruthy();
  });

  test("show each player and speaker, and ask for what is pressed", async () => {
    const position = { at: Date.now(), ms: 65_000, rate: 1 };
    const device = use_page([
      row("mpris", "player:music", { title: "Song", artist: "Artist", album: "", is_playing: true, length: 215_000, volume: 70, can_seek: true, can_go_next: true, can_go_previous: true, position }, "media"),
      row("systemvolume", "sink:speakers", { description: "Speakers", volume: 32_768, max_volume: 65_536, muted: false, is_default: false }, "media"),
      row("device", "commands", ["media_play_pause", "media_set_position", "speaker_set_muted", "speaker_make_default"], ""),
    ]);
    render(<DeviceDetail id={desktop} />);
    expect(await screen.findByText("Song")).toBeTruthy();
    expect(screen.getByText(/1:0\d \/ 3:35/)).toBeTruthy();
    // Only the commands the device offers are drawn.
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(screen.queryByRole("button", { name: /music volume/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "media_play_pause", { player: "music" }, undefined));
    fireEvent.click(screen.getByRole("button", { name: "Forward 10 seconds" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "media_set_position", expect.objectContaining({ player: "music" }), undefined));
    fireEvent.click(screen.getByRole("button", { name: "Mute Speakers" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "speaker_set_muted", { sink: "speakers", muted: true }, undefined));
    fireEvent.click(screen.getByRole("button", { name: "Use this speaker" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "speaker_make_default", { sink: "speakers" }, undefined));
  });

  test("say so when a device has told this one nothing it may see", async () => {
    use_page([]);
    render(<DeviceDetail id={desktop} />);
    expect(await screen.findByText(/has told this device nothing it may see yet/)).toBeTruthy();
  });

  test("show the reason when a command is refused", async () => {
    use_page([row("device", "commands", ["ring"], "")], { state: "refused", reason: "Not allowed on this device." });
    render(
      <>
        <DeviceDetail id={desktop} />
        <Toasts />
      </>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Ring" }));
    expect(await screen.findByText(/Ring on Desktop: it was refused \(Not allowed on this device\.\)/)).toBeTruthy();
  });
});

// ── Power ────────────────────────────────────────────────────────────────────

const power_rows = (): StatusRow[] => [
  row("lock", "locked", false, "power"),
  row("power", "profile", { active: "balanced", available: ["power-saver", "balanced", "performance"] }, "power"),
  row("power", "brightness", 70, "power"),
  row("power", "kept_awake", false, "power"),
  row("device", "commands", ["ring", "lock_session", "power_shutdown", "power_set_profile", "power_set_brightness", "power_keep_awake"], ""),
];

describe("a linked device's power", () => {
  test("asks here before shutting the device down, and sends nothing until confirmed", async () => {
    const device = use_page(power_rows());
    render(
      <>
        <DeviceDetail id={desktop} />
        <Dialogs />
      </>,
    );
    expect(await screen.findByText("Unlocked")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Keep awake" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Lock" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "lock_session", {}, undefined));
    fireEvent.click(screen.getByRole("button", { name: "Shut down" }));
    expect(await screen.findByText("Desktop will shut down now.")).toBeTruthy();
    expect(device.ask_device).not.toHaveBeenCalledWith(desktop, "power_shutdown", {}, undefined);
    const buttons = screen.getAllByRole("button", { name: "Shut down" });
    fireEvent.click(buttons[buttons.length - 1]!);
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "power_shutdown", {}, undefined));
  });

  test("hides power commands the device's list does not let this one ask, and keeps the others", async () => {
    use_page(power_rows(), { state: "done" }, { template: null, grants: [{ grant: "commands:use", domain: "commands", level: "use" }] });
    render(<DeviceDetail id={desktop} />);
    expect(await screen.findByRole("button", { name: "Ring" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Shut down" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Lock" })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Keep awake" })).toBeNull();
  });

  test("shows them once the device's list grants power", async () => {
    use_page(power_rows(), { state: "done" }, { template: null, grants: [{ grant: "commands:use", domain: "commands", level: "use" }, { grant: "commands.power:use", domain: "commands", scope: "power", level: "use" }] });
    render(<DeviceDetail id={desktop} />);
    expect(await screen.findByRole("button", { name: "Shut down" })).toBeTruthy();
  });
});

// ── Notifications ────────────────────────────────────────────────────────────

describe("a linked device's notifications", () => {
  test("lists each one with dismiss and dismiss all, and turns showing them here on", async () => {
    const device = use_page([
      row("notification", "notice:42", { app: "Mail", title: "Lunch?", body: "At noon", at: Date.now(), actions: [] }, "notifications"),
      row("device", "commands", ["notification_dismiss", "notification_dismiss_all"], ""),
    ]);
    render(<DeviceDetail id={desktop} />);
    expect(await screen.findByText("Lunch?")).toBeTruthy();
    expect(screen.getByText("At noon")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss Lunch?" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "notification_dismiss", { id: 42 }, undefined));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss all" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "notification_dismiss_all", {}, undefined));
    fireEvent.click(await screen.findByRole("switch", { name: "Show its notifications here" }));
    await waitFor(() => expect(device.calls.set_setting).toHaveBeenCalledWith("notification_mirrors", [desktop]));
  });

  test("opens one with its buttons and a reply field, and sends what is pressed and written", async () => {
    const device = use_page([
      row("notification", "notice:42", { app: "Chat", title: "Lunch?", body: "At noon", at: Date.now(), actions: ["Mark as read"], can_reply: true }, "notifications"),
      row("device", "commands", ["notification_dismiss", "notification_act", "notification_reply"], ""),
    ]);
    render(<DeviceDetail id={desktop} />);
    fireEvent.click(await screen.findByText("Lunch?"));
    const dialog = await screen.findByRole("dialog", { name: "Lunch?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark as read" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "notification_act", { id: 42, action: "Mark as read" }, undefined));
    fireEvent.change(within(dialog).getByLabelText("Reply"), { target: { value: "Yes" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reply" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "notification_reply", { id: 42, text: "Yes" }, undefined));
    fireEvent.click(within(dialog).getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  test("offers the reply only once the device's list grants messages, and its buttons before", async () => {
    const rows = [
      row("notification", "notice:42", { app: "Chat", title: "Lunch?", body: "At noon", at: Date.now(), actions: ["Mark as read"], can_reply: true }, "notifications"),
      row("device", "commands", ["notification_dismiss", "notification_act", "notification_reply"], ""),
    ];
    const ordinary = { grant: "commands:use", domain: "commands", level: "use" };
    use_page(rows, undefined, { template: null, grants: [ordinary] });
    render(<DeviceDetail id={desktop} />);
    fireEvent.click(await screen.findByText("Lunch?"));
    const dialog = await screen.findByRole("dialog", { name: "Lunch?" });
    expect(within(dialog).getByRole("button", { name: "Mark as read" })).toBeTruthy();
    expect(within(dialog).queryByLabelText("Reply")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reply to Lunch?" })).toBeNull();
    cleanup();
    use_page(rows, undefined, { template: null, grants: [ordinary, { grant: "commands.messages:use", domain: "commands", scope: "messages", level: "use" }] });
    render(<DeviceDetail id={desktop} />);
    expect(await screen.findByRole("button", { name: "Reply to Lunch?" })).toBeTruthy();
  });

  test("draws no button or reply field for a device that does not offer them", async () => {
    use_page([
      row("notification", "notice:42", { app: "Chat", title: "Lunch?", body: "At noon", at: Date.now(), actions: ["Mark as read"] }, "notifications"),
      row("device", "commands", ["notification_dismiss"], ""),
    ]);
    render(<DeviceDetail id={desktop} />);
    fireEvent.click(await screen.findByText("Lunch?"));
    const dialog = await screen.findByRole("dialog", { name: "Lunch?" });
    expect(within(dialog).queryByRole("button", { name: "Mark as read" })).toBeNull();
    expect(within(dialog).queryByLabelText("Reply")).toBeNull();
  });
});

// ── Access ───────────────────────────────────────────────────────────────────

describe("a phone whose user has not allowed a part", () => {
  test("asks for each part on its own page, and offers Android's App info", async () => {
    const device = use_page([row("notification", "access", false, "notifications", me), row("sms", "access", false, "messages", me), row("contacts", "access", true, "contacts", me), row("lock", "access", false, "power", me)]);
    render(<DeviceDetail id={me} />);
    fireEvent.click(await screen.findByRole("button", { name: "Allow Notifications and media" }));
    await waitFor(() => expect(device.own.open_access_setting).toHaveBeenCalledWith("notification_access"));
    fireEvent.click(screen.getByRole("button", { name: "Allow Messages" }));
    await waitFor(() => expect(permissions.request_permissions).toHaveBeenCalledWith(["android.permission.READ_SMS", "android.permission.SEND_SMS"]));
    // Android asks no more, so its page about X-Control is opened instead.
    await waitFor(() => expect(permissions.open_app_settings).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Allow Lock" }));
    await waitFor(() => expect(device.own.open_access_setting).toHaveBeenCalledWith("lock"));
    fireEvent.click(screen.getByRole("button", { name: "App info" }));
    await waitFor(() => expect(device.own.open_access_setting).toHaveBeenCalledWith("app_info"));
    expect(screen.queryByRole("button", { name: "Allow Contacts" })).toBeNull();
    expect(screen.getByText(/Allow restricted settings/)).toBeTruthy();
  });

  test("is told of on another device without the buttons, and not at all once allowed", async () => {
    use_page([row("mpris", "access", false, "media"), row("telephony", "access", false, "calls")]);
    render(<DeviceDetail id={desktop} />);
    expect(await screen.findByText(/Not allowed on Desktop yet: Notifications and media, calls\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Allow/ })).toBeNull();
    cleanup();
    use_page([row("mpris", "access", true, "media")]);
    render(<DeviceDetail id={desktop} />);
    expect(await screen.findByRole("heading", { name: "Desktop" })).toBeTruthy();
    expect(screen.queryByText("Needs your permission")).toBeNull();
  });
});

// ── Calls and messages ───────────────────────────────────────────────────────

describe("a phone's calls and messages", () => {
  const rows = (): StatusRow[] => [
    row("telephony", "call", { state: "ringing", number: "+1 555 0100", name: "Ada Example", since: 1 }, "calls"),
    row("telephony", "missed:7", { number: "+1 555 0177", name: null, at: 5 }, "calls"),
    row("sms", "conversation:3", { numbers: ["+15550100000"], unread: 1 }, "messages"),
    row("sms", "message:21", { conversation: "3", body: "See you there", at: 2, is_sent: false }, "messages"),
    row("sms", "message:20", { conversation: "3", body: "At noon?", at: 1, is_sent: true }, "messages"),
    row("contacts", "contact:9", { name: "Ada Example", numbers: ["(555) 010-0000"] }, "contacts"),
    row("connectivity_report", "sim:0", { carrier: "Example Mobile", signal: 3 }),
    row("device", "commands", ["silence_ringer", "send_message"], ""),
  ];

  test("shows who rings with Silence, the missed calls and the SIM", async () => {
    const device = use_page(rows());
    render(<DeviceDetail id={desktop} />);
    fireEvent.click(await screen.findByRole("button", { name: "Silence" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "silence_ringer", undefined, undefined));
    expect(screen.getAllByText("+1 555 0177").length).toBeGreaterThan(0);
    expect(screen.getByText("Example Mobile, 3 of 4 bars")).toBeTruthy();
  });

  test("opens a conversation under the contact's name and answers it", async () => {
    const device = use_page(rows());
    render(<DeviceDetail id={desktop} />);
    fireEvent.click(await screen.findByText("See you there"));
    const dialog = await screen.findByRole("dialog", { name: "Ada Example" });
    expect(within(dialog).getAllByRole("listitem").map((item) => item.querySelector("p")!.textContent)).toEqual(["At noon?", "See you there"]);
    fireEvent.change(within(dialog).getByLabelText("Message"), { target: { value: "Yes" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "send_message", { number: "+15550100000", text: "Yes" }, undefined));
  });

  test("writes a new message to a contact by name or to a number", async () => {
    const device = use_page(rows());
    render(<DeviceDetail id={desktop} />);
    fireEvent.click(await screen.findByRole("button", { name: "New message" }));
    const dialog = await screen.findByRole("dialog", { name: "New message" });
    fireEvent.change(within(dialog).getByLabelText("To"), { target: { value: "ada example" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    fireEvent.change(await within(dialog).findByLabelText("Message"), { target: { value: "Hello" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "send_message", { number: "(555) 010-0000", text: "Hello" }, undefined));
    expect(number_for([], "+1 555 0100")).toBe("+1 555 0100");
    expect(number_for([], "Nobody")).toBeNull();
  });
});

// ── On this device ───────────────────────────────────────────────────────────

describe("what this device does for another", () => {
  test("is chosen on the other's page, each kept on this device", async () => {
    const device = use_page([row("battery", "charge", 40), row("telephony", "access", true, "calls"), row("device", "commands", ["set_clipboard"], "")]);
    render(<DeviceDetail id={desktop} />);
    for (const [name, setting] of [["Send it what I copy here", "clipboard_devices"], ["Pause media here during its calls", "call_pause_devices"], ["Lower the speakers here during its calls", "call_lower_devices"]] as const) {
      fireEvent.click(await screen.findByRole("switch", { name }));
      await waitFor(() => expect(device.calls.set_setting).toHaveBeenCalledWith(setting, [desktop]));
    }
    fireEvent.change(screen.getByLabelText("Warn when its battery is low"), { target: { value: "20" } });
    await waitFor(() => expect(device.calls.set_setting).toHaveBeenCalledWith("battery_warnings", { [desktop]: 20 }));
  });

  test("a phone sends its clipboard by hand, and says why", async () => {
    const device = use_page([row("device", "commands", ["set_clipboard"], "")], undefined, undefined, undefined, "android");
    render(<DeviceDetail id={desktop} />);
    fireEvent.click(await screen.findByRole("button", { name: "Send this phone's clipboard" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "set_clipboard", { text: "copied here" }, undefined));
    expect(screen.getByText(/only while it is open/)).toBeTruthy();
    expect(screen.queryByRole("switch", { name: "Send it what I copy here" })).toBeNull();
  });
});

describe("the page Android's share sheet opens", () => {
  test("sends a link or text only to the device pressed, among those that take it", async () => {
    const device = use_page([row("device", "commands", ["share_link", "share_text"], "")], undefined, undefined, undefined, "android");
    render(<SendPage text="https://example.org/a" />);
    const button = await screen.findByRole("button", { name: "Send to Desktop" });
    expect(device.ask_device).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "share_link", { url: "https://example.org/a" }, undefined));
    cleanup();
    use_page([row("device", "commands", ["ring"], "")]);
    render(<SendPage text="words" />);
    expect(await screen.findByText("No device takes it")).toBeTruthy();
  });
});

// ── Saved commands and share ─────────────────────────────────────────────────

describe("a linked device's saved commands and share", () => {
  const rows = (): StatusRow[] => [row("runcommand", "saved", [{ id: "c1", name: "Lock screen" }], "run"), row("device", "commands", ["run_saved_command", "share_text", "share_link"], "")];

  test("runs a saved command by its id, and sends text and a link", async () => {
    const device = use_page(rows());
    render(<DeviceDetail id={desktop} />);
    fireEvent.click(await screen.findByRole("button", { name: "Lock screen" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "run_saved_command", { id: "c1" }, undefined));
    fireEvent.change(screen.getByLabelText("Text to share"), { target: { value: "the garden key" } });
    fireEvent.click(screen.getByRole("button", { name: "Share" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "share_text", { text: "the garden key" }, undefined));
    fireEvent.change(screen.getByLabelText("Link to open there"), { target: { value: "https://example.org/" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "share_link", { url: "https://example.org/" }, undefined));
  });

  test("hides saved commands when the device's list does not let this one run them", async () => {
    use_page(rows(), { state: "done" }, { template: null, grants: [{ grant: "commands:use", domain: "commands", level: "use" }] });
    render(<DeviceDetail id={desktop} />);
    expect(await screen.findByLabelText("Text to share")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Lock screen" })).toBeNull();
  });
});

// ── Readings and services ────────────────────────────────────────────────────

describe("a linked device's readings and services", () => {
  const rows = (commands: string[]): StatusRow[] => [
    row("processor", "processor", { model: "Sample", cores: 4, busy: 37, load: 1.2 }),
    row("processor", "memory", { used: 52, total_gib: 16, swap_used: null }),
    row("processor", "restart_needed", true),
    row("disks", "disk:/", { used: 58, total_gib: 500, free_gib: 212 }),
    row("disks", "traffic", { read_kb: null, written_kb: 1500 }),
    row("network", "address", "192.168.1.40"),
    row("network", "wifi", { network: "Home", signal_dbm: -55 }),
    row("network", "card:eth0", { download_kb: 812, upload_kb: 0 }),
    row("temperatures", "sensor:cpu", { label: "Processor package", celsius: 55 }),
    row("session", "user", "sample", "power"),
    row("session", "idle_since", Date.now() - 600_000, "power"),
    row("session", "camera", true, "power"),
    row("session", "microphone", true, "power"),
    row("system_services", "service:system:backup.service", { unit: "backup.service", user: false, state: "inactive", running: false }, "run"),
    row("device", "commands", commands, ""),
  ];

  test("says each reading in words", async () => {
    use_page(rows([]));
    render(<DeviceDetail id={desktop} />);
    expect(await screen.findByText("37% of 4 cores, load 1.2")).toBeTruthy();
    for (const text of ["52% of 16 GiB", "Waits for a restart", "58% used, 212 of 500 GiB free", "—, 1.5 MB/s", "192.168.1.40", "Home, -55 dBm", "812 kB/s down, 0 B/s up", "55 °C", "sample", "10m", "Camera, microphone"]) expect(screen.getByText(text)).toBeTruthy();
    // Without the command a service is only told of.
    expect(screen.getByText("backup.service")).toBeTruthy();
    expect(screen.queryByRole("switch", { name: "backup.service" })).toBeNull();
  });

  test("starts a service where the device offers it, and types there", async () => {
    const device = use_page(rows(["service_set_running", "type_text"]));
    render(<DeviceDetail id={desktop} />);
    fireEvent.click(await screen.findByRole("switch", { name: "backup.service" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "service_set_running", { service: "system:backup.service", running: true }, undefined));
    fireEvent.change(screen.getByLabelText("Text to type there"), { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Type" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "type_text", { text: "hello" }, undefined));
  });
});
