// What the tray shows above the base app's Show and Quit rows, worked out apart from Electron: requests to pair, then
// each paired device with its battery, each opening its page.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { AppTrayRows } from "@x-tech-laboratories/x-app/app/desktop";
import { tray_groups, type TrayRow } from "@x-tech-laboratories/x-app/electron/tray";

import type { DeviceView } from "../shared/devices/model.ts";
import type { BatteryState } from "../shared/plugins/states.ts";

// ── Menu ─────────────────────────────────────────────────────────────────────

// A device as one line: its name, then its battery or that it is away.
export function device_label(device: DeviceView): string {
  if (!device.is_connected) return `${device.name} — not connected`;
  const battery = device.plugins.battery as BatteryState | undefined;
  return battery && battery.charge >= 0 ? `${device.name} — ${battery.charge}%${battery.is_charging ? " charging" : ""}` : device.name;
}

// Requests to pair first, then each paired device, and the tooltip saying how many are connected.
export function tray_view(devices: DeviceView[], open: (route: string) => void): { tooltip: string; rows: TrayRow[] } {
  const asking = devices
    .filter((device) => device.pair_state === "incoming")
    .map((device): TrayRow => ({ kind: "item", label: `${device.name} asks to pair`, run: () => open(`#/devices/${device.id}`) }));
  const paired = devices
    .filter((device) => device.pair_state === "paired")
    .map((device): TrayRow => ({ kind: "item", label: device_label(device), run: () => open(`#/devices/${device.id}`) }));
  const connected = devices.filter((device) => device.pair_state === "paired" && device.is_connected).length;
  return { tooltip: `X-Control — ${connected} ${connected === 1 ? "device" : "devices"} connected`, rows: tray_groups(asking, paired) };
}

// The tray's own rows, read from the daemon the window works on.
export const tray_rows: AppTrayRows = async ({ call, open }) => tray_view((await call("devices/list_devices")) as DeviceView[], open);
