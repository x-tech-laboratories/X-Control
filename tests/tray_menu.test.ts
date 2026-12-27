import type { PeerStatus } from "@x-tech-laboratories/x-app/sync_protocol";
import { describe, expect, test, vi } from "vitest";

import { tray_rows, tray_view } from "../src/main/tray_menu.ts";

const peer = (device: string, name: string, state: PeerStatus["state"]): PeerStatus => ({ device, name, addresses: [], state, last_synced_at: "", error: "" });
const battery = (device: string, key: string, value: unknown) => ({ device, plugin: "battery", key, scope: "status", value, changed_at: 1 });

describe("the tray", () => {
  test("lists each linked device with its battery or that it is offline, and opens its page", () => {
    const open = vi.fn();
    const view = tray_view([peer("a", "Desk", "idle"), peer("b", "Pocket", "offline")], [battery("a", "charge", 80), battery("a", "is_charging", true)], open);
    expect(view.tooltip).toBe("X-Control — 1 device online");
    const rows = view.rows.filter((row) => row.kind === "item");
    expect(rows.map((row) => row.label)).toEqual(["Desk — 80% charging", "Pocket — offline"]);
    rows[0]!.run!();
    expect(open).toHaveBeenCalledWith("#/devices/a");
  });

  test("shows no rows of its own where the daemon does not tell of its devices", async () => {
    const call = vi.fn(async () => Promise.reject(new Error("no such call")));
    expect(await tray_rows({ call, open: () => undefined })).toEqual({ rows: [] });
  });
});
