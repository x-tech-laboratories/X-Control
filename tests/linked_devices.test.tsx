// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import "@x-tech-laboratories/x-app/web/react/test_stubs";
import type { PageApi } from "@x-tech-laboratories/x-app/app/protocol";
import { Toasts } from "@x-tech-laboratories/x-app/web/react/toasts";
import { Dialogs } from "@x-tech-laboratories/x-app/web/react/dialog";

import type { StatusRow } from "../src/shared/device_status/store.ts";
import { set_page_api } from "../src/web/api.ts";
import { LinkedDevicesSection } from "../src/web/devices/LinkedDevices.tsx";

// ── Setup ────────────────────────────────────────────────────────────────────

const desktop = "d".repeat(64);

function row(plugin: string, key: string, value: unknown, scope = "status"): StatusRow {
  return { device: desktop, plugin, key, scope, value, changed_at: 1 };
}

function use_page(rows: StatusRow[], answer: { state: string; reason?: string } = { state: "done" }, allows: { template: null; grants: Record<string, unknown>[] } | null = null) {
  const device = {
    get_sync_status: vi.fn(async () => ({ state: "idle", device: "me", name: "Laptop", addresses: [], peers: [{ device: desktop, name: "Desktop", addresses: [], state: "idle", last_synced_at: "", error: "" }], last_synced_at: "", pending_changes: 0, error: "" })),
    ask_device: vi.fn(async (to: string, command: string) => ({ id: "r1", from_device: "me", to_device: to, command, scope: "find", asked_at: 0, expires_at: 1, state: "waiting", answered_at: null })),
    get_request: vi.fn(async () => ({ id: "r1", from_device: "me", to_device: desktop, command: "ring", scope: "find", asked_at: 0, expires_at: 1, answered_at: 1, ...answer })),
  };
  const calls = { get_settings: vi.fn(async () => ({ notification_mirrors: [] })), set_setting: vi.fn(async () => {}), list_device_status: vi.fn(async () => rows), list_device_permissions: vi.fn(async () => [{ device: desktop, listed: true, template: "standard", grants: [], allows_this_device: allows, followed: false, set_by: [] }]) };
  set_page_api({ host: "desktop", calls: calls as unknown as PageApi["calls"], device: device as unknown as PageApi["device"], backups: null, on_change: () => () => {} });
  return Object.assign(device, { calls });
}

afterEach(cleanup);

// ── Tests ────────────────────────────────────────────────────────────────────

describe("X-Control's other devices", () => {
  test("show each device's battery and network, and a button for each command it offers", async () => {
    const device = use_page([row("battery", "charge", 81), row("battery", "is_charging", true), row("connectivity_report", "online", true), row("connectivity_report", "wifi_network", "Home"), row("device", "commands", ["ring", "set_clipboard"], "")]);
    render(<LinkedDevicesSection />);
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
    render(<LinkedDevicesSection />);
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
    render(<LinkedDevicesSection />);
    expect(await screen.findByText(/has told this device nothing it may see yet/)).toBeTruthy();
  });

  test("show the reason when a command is refused", async () => {
    use_page([row("device", "commands", ["ring"], "")], { state: "refused", reason: "Not allowed on this device." });
    render(
      <>
        <LinkedDevicesSection />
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
        <LinkedDevicesSection />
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
    render(<LinkedDevicesSection />);
    expect(await screen.findByRole("button", { name: "Ring" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Shut down" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Lock" })).toBeNull();
    expect(screen.queryByRole("switch", { name: "Keep awake" })).toBeNull();
  });

  test("shows them once the device's list grants power", async () => {
    use_page(power_rows(), { state: "done" }, { template: null, grants: [{ grant: "commands:use", domain: "commands", level: "use" }, { grant: "commands.power:use", domain: "commands", scope: "power", level: "use" }] });
    render(<LinkedDevicesSection />);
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
    render(<LinkedDevicesSection />);
    expect(await screen.findByText("Lunch?")).toBeTruthy();
    expect(screen.getByText("At noon")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss Lunch?" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "notification_dismiss", { id: 42 }, undefined));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss all" }));
    await waitFor(() => expect(device.ask_device).toHaveBeenCalledWith(desktop, "notification_dismiss_all", {}, undefined));
    fireEvent.click(await screen.findByRole("switch", { name: "Show its notifications here" }));
    await waitFor(() => expect(device.calls.set_setting).toHaveBeenCalledWith("notification_mirrors", [desktop]));
  });
});

// ── Saved commands and share ─────────────────────────────────────────────────

describe("a linked device's saved commands and share", () => {
  const rows = (): StatusRow[] => [row("runcommand", "saved", [{ id: "c1", name: "Lock screen" }], "run"), row("device", "commands", ["run_saved_command", "share_text", "share_link"], "")];

  test("runs a saved command by its id, and sends text and a link", async () => {
    const device = use_page(rows());
    render(<LinkedDevicesSection />);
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
    render(<LinkedDevicesSection />);
    expect(await screen.findByLabelText("Text to share")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Lock screen" })).toBeNull();
  });
});
