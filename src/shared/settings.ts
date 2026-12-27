// X-Control's own settings beside the base app's, kept as JSON values by key: how long history is kept, and the
// devices whose notifications this one shows.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { SettingSpec } from "@x-tech-laboratories/x-app/settings";

import { mirrors_setting } from "./device_status/features.ts";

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
};

export const settings_descriptions = {
  get_settings:
    "The settings by key, the ones never set at their defaults. history_days is how long run commands' versions are kept; plugins holds each plugin's on or off and settings by plugin id; notification_mirrors lists the linked X-Control devices whose notifications this device shows on its own desktop.",
};
