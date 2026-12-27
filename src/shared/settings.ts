// X-Control's own settings beside the base app's, kept as JSON values by key: how long history is kept, and what
// this device does for each of the others.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { SettingSpec } from "@x-tech-laboratories/x-app/settings";

import { battery_warnings_setting, call_lower_setting, call_pause_setting, clipboard_setting, mirrors_setting } from "./device_status/features.ts";

// ── Settings ─────────────────────────────────────────────────────────────────

// How many days of changes the history keeps until the user chooses.
export const history_days = 180;

// What an older X-Control may have left in this device's database: nothing reads it now, but it still never leaves the device.
const retired_settings: Record<string, SettingSpec> = {
  ...Object.fromEntries(["enabled", "broker", "username", "discovery_prefix", "base_topic", "interval"].map((name) => [`home_assistant.${name}`, { local: true }])),
  "home_assistant.password": { local: true, secret: true },
  "system_bridge.enabled": { local: true },
  "system_bridge.port": { local: true },
};

export const control_settings: Record<string, SettingSpec> = {
  ...retired_settings,
  // The linked X-Control devices whose notifications this one shows on its own desktop, by device id; none until chosen.
  [mirrors_setting]: { default: [], local: true },
  // The charge at which this device warns of another's battery, by device id.
  [battery_warnings_setting]: { default: {}, local: true },
  // The devices sent what is copied on this computer, and the phones whose calls pause its players or lower its speakers.
  [clipboard_setting]: { default: [], local: true },
  [call_pause_setting]: { default: [], local: true },
  [call_lower_setting]: { default: [], local: true },
};

export const settings_descriptions = {
  get_settings:
    "The settings by key, the ones never set at their defaults. history_days is how long run commands' versions are kept; plugins holds each plugin's on or off and settings by plugin id; notification_mirrors lists the linked X-Control devices whose notifications this device shows on its own desktop; battery_warnings holds the percentage at which this device warns of another's battery, by device id; clipboard_devices lists the devices sent what is copied here, and call_pause_devices and call_lower_devices the phones whose calls pause this computer's players or lower its speakers.",
};
