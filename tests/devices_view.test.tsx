// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import "@x-tech-laboratories/x-app/web/react/test_stubs";
import { Dialogs } from "@x-tech-laboratories/x-app/web/react/dialog";
import { AppView } from "@x-tech-laboratories/x-app/app/web/app_page";
import { SettingRows } from "@x-tech-laboratories/x-app/web/react/setting_rows";

import type { DeviceView } from "../src/shared/devices/model.ts";
import { control_shown } from "../src/shared/settings_shown.ts";
import type { PageApi } from "@x-tech-laboratories/x-app/app/protocol";
import { set_page_api } from "../src/web/api.ts";
import { CommandsView } from "../src/web/commands/CommandsView.tsx";
import { DeviceDetail } from "../src/web/devices/DeviceView.tsx";
import { DevicesView } from "../src/web/devices/DevicesView.tsx";
import { control_pages } from "../src/web/pages.tsx";
import { forget_page_plugins } from "../src/web/plugins.tsx";

// ── Setup ────────────────────────────────────────────────────────────────────

function device(overrides: Partial<DeviceView>): DeviceView {
  return {
    id: "a".repeat(32),
    name: "Phone",
    type: "phone",
    pair_state: "paired",
    is_connected: true,
    address: "10.0.0.2",
    incoming: ["kdeconnect.share.request", "kdeconnect.clipboard", "kdeconnect.ping", "kdeconnect.findmyphone.request"],
    outgoing: ["kdeconnect.notification"],
    verification_key: null,
    fingerprint: "AA:BB",
    paired_at: "2026-11-25T10:00:00.000Z",
    last_seen: null,
    plugins: {},
    ...overrides,
  };
}

let calls: Record<string, ReturnType<typeof vi.fn>>;

function use_devices(devices: DeviceView[]): void {
  calls = {
    list_devices: vi.fn(async () => devices),
    get_device: vi.fn(async (id: string) => devices.find((found) => found.id === id)),
    list_device_actions: vi.fn(async () => [
      { id: "ping.send", plugin_id: "ping", label: "Ping", description: "Pings it." },
      { id: "findmyphone.ring", plugin_id: "findmyphone", label: "Ring", description: "Rings it." },
    ]),
    get_this_device: vi.fn(async () => ({ id: "b".repeat(32), name: "Laptop", type: "laptop", tcp_port: 1716, fingerprint: "CC:DD", discovery: true, bluetooth: { state: "waiting", error: "another app holds it" } })),
    accept_pairing: vi.fn(async () => undefined),
    reject_pairing: vi.fn(async () => undefined),
    run_device_action: vi.fn(async () => undefined),
    get_settings: vi.fn(async () => ({ plugins: {} })),
    set_setting: vi.fn(async () => undefined),
    list_commands: vi.fn(async () => [{ id: "c1", name: "Lock", command: "loginctl lock-session", position: 0 }]),
    list_readings: vi.fn(async () => []),
    get_home_assistant_status: vi.fn(async () => ({ state: "off", broker: "", base_topic: "x-control", entities: 0, error: null })),
    save_command: vi.fn(async () => "c2"),
  };
  const table = calls as unknown as NonNullable<PageApi["tables"]>[string];
  set_page_api({ host: "desktop", calls: calls as unknown as PageApi["calls"], tables: { devices: table, computer: table, system_bridge: table }, device: null, backups: null, on_change: () => () => {} });
}

beforeEach(() => forget_page_plugins());
afterEach(() => {
  cleanup();
  location.hash = "";
});

// ── Devices ──────────────────────────────────────────────────────────────────

describe("the Devices page", () => {
  test("lists each device with its pairing and battery, and this device", async () => {
    use_devices([device({ plugins: { battery: { charge: 80, is_charging: true } } })]);
    render(<DevicesView />);
    expect(await screen.findByText("Phone")).toBeTruthy();
    expect(screen.getByText("Paired")).toBeTruthy();
    expect(screen.getByText(/battery 80% charging/)).toBeTruthy();
    expect(await screen.findByText("This device")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy fingerprint" })).toBeTruthy();
  });

  test("shows a request to pair with its key, and accepts it", async () => {
    use_devices([device({ pair_state: "incoming", verification_key: "ABCD1234" })]);
    render(<DevicesView />);
    expect(await screen.findByText("ABCD1234")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(calls.accept_pairing).toHaveBeenCalledWith("a".repeat(32));
  });
  test("shows this device in the Devices sidebar tree instead of a separate This computer section", async () => {
    use_devices([device({})]);
    calls.get_this_device!.mockResolvedValue({ id: "b".repeat(32), name: "Odin", type: "desktop", tcp_port: 1716, fingerprint: "CC:DD", discovery: true, bluetooth: { state: "off", error: null } });
    location.hash = "#/devices/this";
    render(<AppView pages={control_pages} />);
    expect(await screen.findByRole("treeitem", { name: "Odin (This Device)" })).toBeTruthy();
    expect(screen.queryByRole("treeitem", { name: "This computer" })).toBeNull();
    expect(await screen.findByRole("heading", { name: "Odin (This Device)" })).toBeTruthy();
  });
});

describe("a device's page", () => {
  test("offers its quick actions and runs one", async () => {
    use_devices([device({})]);
    render(<DeviceDetail id={"a".repeat(32)} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ring" }));
    expect(calls.run_device_action).toHaveBeenCalledWith("a".repeat(32), "findmyphone.ring", {});
  });

  test("shows the plugins' panels and acts through them", async () => {
    const notification = { id: "n1", app: "Messages", title: "Alex", text: "Hello", time: Date.now(), is_clearable: true, actions: [], reply_id: "r1" };
    use_devices([device({ plugins: { battery: { charge: 42, is_charging: false }, notification: { notifications: [notification] } } })]);
    render(<DeviceDetail id={"a".repeat(32)} />);
    expect(await screen.findByText("42%")).toBeTruthy();
    expect(screen.getByText("Hello")).toBeTruthy();
    const grid = screen.getByRole("list", { name: "Phone panels" });
    // Only plugins with a visible panel (battery, notification, share, clipboard) become grid cards.
    expect(within(grid).getAllByRole("article")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(calls.run_device_action).toHaveBeenCalledWith("a".repeat(32), "notification.dismiss", { id: "n1" });

    fireEvent.change(screen.getByRole("textbox", { name: "A link to open on the device" }), { target: { value: "https://example.org/" } });
    fireEvent.click(screen.getByRole("button", { name: "Send link" }));
    expect(calls.run_device_action).toHaveBeenCalledWith("a".repeat(32), "share.url", { url: "https://example.org/" });
  });

  test("toggles layout edit mode and resets saved device card layout", async () => {
    const id = "a".repeat(32);
    const key = `x-control-device-layout-${id}`;
    localStorage.setItem(key, JSON.stringify([{ id: "battery", x: 0, y: 0, w: 4, h: 2 }]));
    use_devices([device({ id, plugins: { battery: { charge: 65, is_charging: false } } })]);
    render(<DeviceDetail id={id} />);
    expect(await screen.findByText("65%")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Move Battery" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Edit layout" }));
    expect(screen.getByRole("button", { name: "Move Battery" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset layout" }));
    expect(localStorage.getItem(key)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("button", { name: "Move Battery" })).toBeNull();
    expect(screen.getByRole("button", { name: "Edit layout" })).toBeTruthy();
  });

  test("opens a conversation with contacts' names and sends a reply", async () => {
    const message = { id: 1, thread_id: 4, addresses: ["+15550100"], body: "See you there", date: Date.now(), is_sent: false, is_read: true };
    use_devices([device({ plugins: { sms: { conversations: [{ thread_id: 4, addresses: ["+15550100"], messages: [message] }] }, contacts: { contacts: [{ uid: "u1", name: "Alex", phones: ["+1 555 0100"] }] } } })]);
    render(<DeviceDetail id={"a".repeat(32)} />);
    fireEvent.click(await screen.findByRole("button", { name: "Alex" }));
    expect(calls.run_device_action).toHaveBeenCalledWith("a".repeat(32), "sms.open", { thread_id: 4 });
    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: "On my way" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(calls.run_device_action).toHaveBeenCalledWith("a".repeat(32), "sms.send", { addresses: ["+15550100"], message: "On my way" });
  });

  test("shows a ringing call, the screen lock and each SIM, and acts through them", async () => {
    const id = "a".repeat(32);
    const signals = { "1": { network: "4G", strength: 3 }, "2": { network: "", strength: 9 } };
    use_devices([device({ plugins: { telephony: { call: { event: "ringing", caller: "Alex" } }, lock: { is_locked: true }, connectivity_report: { signals } } })]);
    render(<DeviceDetail id={id} />);
    expect(await screen.findByText("Incoming call")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mute ringing" }));
    expect(calls.run_device_action).toHaveBeenCalledWith(id, "telephony.mute", {});
    expect(screen.getByText("Locked")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    expect(calls.run_device_action).toHaveBeenCalledWith(id, "lock.unlock", {});
    expect(screen.getByText("SIM 1")).toBeTruthy();
    expect(screen.getByText("4G, good")).toBeTruthy();
    expect(screen.getByText("9")).toBeTruthy();
  });

  test("shows a call under way and an unlocked screen", async () => {
    const id = "a".repeat(32);
    use_devices([device({ plugins: { telephony: { call: { event: "talking", caller: "Sam" } }, lock: { is_locked: false }, connectivity_report: { signals: { "1": { network: "LTE", strength: 2 } } } } })]);
    render(<DeviceDetail id={id} />);
    expect(await screen.findByText("On a call")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mute ringing" })).toBeNull();
    expect(screen.getByText("Unlocked")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Lock" }));
    expect(calls.run_device_action).toHaveBeenCalledWith(id, "lock.lock", {});
    expect(screen.getByText("Signal")).toBeTruthy();
  });

  test("lets a request to pair be cancelled", async () => {
    use_devices([device({ pair_state: "requested" })]);
    render(<DeviceDetail id={"a".repeat(32)} />);
    fireEvent.click(await screen.findByRole("button", { name: "Cancel request" }));
    expect(calls.reject_pairing).toHaveBeenCalledWith("a".repeat(32));
  });

  test("offers pairing to a connected device that is not paired", async () => {
    use_devices([device({ pair_state: "unpaired" })]);
    render(<DeviceDetail id={"a".repeat(32)} />);
    expect(await screen.findByRole("button", { name: "Pair" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit layout" })).toBeNull();
  });
});

describe("the Commands page", () => {
  test("lists the commands and asks before removing one", async () => {
    use_devices([]);
    render(
      <>
        <CommandsView />
        <Dialogs />
      </>,
    );
    expect(await screen.findByText("loginctl lock-session")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete Lock" }));
    expect(await screen.findByText("Remove Lock?")).toBeTruthy();
  });

  test("adds a command through the spec dialog", async () => {
    use_devices([]);
    render(
      <>
        <CommandsView />
        <Dialogs />
      </>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Add a command" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Sleep" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Command" }), { target: { value: "systemctl suspend" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(calls.save_command).toHaveBeenCalledWith({ id: undefined, name: "Sleep", command: "systemctl suspend" });
  });
});

describe("Home Assistant settings", () => {
  test("disables dependent rows while the link is off", () => {
    const save = vi.fn(async () => undefined);
    const keys = ["home_assistant.enabled", "home_assistant.broker", "home_assistant.interval"];
    const { rerender } = render(<SettingRows specs={control_shown} keys={keys} settings={{ "home_assistant.enabled": false }} set_setting={save} />);
    expect((screen.getByRole("textbox", { name: "Broker" }) as HTMLInputElement).closest("fieldset")?.disabled).toBe(true);
    rerender(<SettingRows specs={control_shown} keys={keys} settings={{ "home_assistant.enabled": true }} set_setting={save} />);
    expect((screen.getByRole("textbox", { name: "Broker" }) as HTMLInputElement).closest("fieldset")?.disabled).toBe(false);
  });
});
