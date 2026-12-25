// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import "@x-tech-laboratories/x-app/web/react/test_stubs";
import type { PageApi } from "@x-tech-laboratories/x-app/app/protocol";
import { Toasts } from "@x-tech-laboratories/x-app/web/react/toasts";

import type { StatusRow } from "../src/shared/device_status/store.ts";
import { set_page_api } from "../src/web/api.ts";
import { LinkedDevicesSection } from "../src/web/devices/LinkedDevices.tsx";

// ── Setup ────────────────────────────────────────────────────────────────────

const desktop = "d".repeat(64);

function row(plugin: string, key: string, value: unknown, scope = "status"): StatusRow {
  return { device: desktop, plugin, key, scope, value, changed_at: 1 };
}

function use_page(rows: StatusRow[], answer: { state: string; reason?: string } = { state: "done" }) {
  const device = {
    get_sync_status: vi.fn(async () => ({ state: "idle", device: "me", name: "Laptop", addresses: [], peers: [{ device: desktop, name: "Desktop", addresses: [], state: "idle", last_synced_at: "", error: "" }], last_synced_at: "", pending_changes: 0, error: "" })),
    ask_device: vi.fn(async (to: string, command: string) => ({ id: "r1", from_device: "me", to_device: to, command, scope: "find", asked_at: 0, expires_at: 1, state: "waiting", answered_at: null })),
    get_request: vi.fn(async () => ({ id: "r1", from_device: "me", to_device: desktop, command: "ring", scope: "find", asked_at: 0, expires_at: 1, answered_at: 1, ...answer })),
  };
  const calls = { list_device_status: vi.fn(async () => rows) };
  set_page_api({ host: "desktop", calls: calls as unknown as PageApi["calls"], device: device as unknown as PageApi["device"], backups: null, on_change: () => () => {} });
  return device;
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
