// What the owner's other X-Control devices say about themselves, for a plugin that does something here for one of them,
// such as warning of its battery: their rows as they reached this device, and which of them a local setting names.

// ── Imports ──────────────────────────────────────────────────────────────────

import { read_setting } from "@x-tech-laboratories/x-app/settings";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

import { name_key, offered_plugin } from "../shared/device_status/features.ts";

// ── Rows ─────────────────────────────────────────────────────────────────────

export interface OtherDeviceRow {
  // The X-App device id of the device that wrote it.
  device: string;
  key: string;
  value: unknown;
  // By that device's clock, in milliseconds.
  changed_at: number;
}

export interface OtherDevices {
  // One plugin's rows of every other device.
  rows(plugin: string): OtherDeviceRow[];
  // The name the device gives itself.
  name_of(device: string): string;
  // A local setting listing devices by id.
  chosen(setting: string): string[];
  // A local setting with a value for each device, by id.
  choices(setting: string): Record<string, unknown>;
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export function other_devices(database: () => SqlDatabase, me: () => string): OtherDevices {
  const rows = (plugin: string): OtherDeviceRow[] => {
    const found = database().prepare("SELECT device, key, value, changed_at FROM device_status WHERE plugin = ? AND device <> ?").all(plugin, me()) as unknown as (OtherDeviceRow & { value: string })[];
    return found.map((row) => ({ ...row, value: parsed(row.value) }));
  };
  return {
    rows,
    name_of(device) {
      const name = rows(offered_plugin).find((row) => row.device === device && row.key === name_key)?.value;
      return typeof name === "string" && name ? name : "Another device";
    },
    chosen(setting) {
      const value = read_setting(database(), setting);
      return Array.isArray(value) ? value.filter((device): device is string => typeof device === "string" && device !== me()) : [];
    },
    choices(setting) {
      const value = read_setting(database(), setting);
      return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
    },
  };
}
