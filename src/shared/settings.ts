// X-Control's own settings beside the base app's, kept as JSON values by key: the plugins' on or off and their
// settings, which sync, and this computer's link to Home Assistant and its System Bridge server, which never do.

// ── Imports ──────────────────────────────────────────────────────────────────

import { settings_of, type SettingSpec } from "@x-tech-laboratories/x-app/settings";

import { mirrors_setting } from "./device_status/features.ts";

// ── Settings ─────────────────────────────────────────────────────────────────

// How many days of changes the history keeps until the user chooses.
export const history_days = 180;

// The link to Home Assistant over MQTT, which each computer makes for itself.
export const home_assistant_setting_defaults: Record<string, unknown> = {
  "home_assistant.enabled": false,
  // Such as mqtt://homeassistant.local:1883.
  "home_assistant.broker": "",
  "home_assistant.username": "",
  "home_assistant.password": "",
  "home_assistant.discovery_prefix": "homeassistant",
  "home_assistant.base_topic": "x-control",
  // Seconds between readings.
  "home_assistant.interval": 10,
};

// This computer's System Bridge server, which each computer runs for itself.
export const system_bridge_setting_defaults: Record<string, unknown> = {
  "system_bridge.enabled": false,
  "system_bridge.port": 9170,
};

export const control_settings: Record<string, SettingSpec> = {
  ...settings_of(home_assistant_setting_defaults, { local: true }),
  "home_assistant.password": { default: "", local: true, secret: true },
  ...settings_of(system_bridge_setting_defaults, { local: true }),
  // The linked X-Control devices whose notifications this one shows on its own desktop, by device id; none until chosen.
  [mirrors_setting]: { default: [], local: true },
};

export const settings_descriptions = {
  get_settings:
    "The settings by key, the ones never set at their defaults. history_days is how long run commands' versions are kept; plugins holds each plugin's on or off and settings by plugin id; home_assistant.* is this device's link to Home Assistant over MQTT, its password hidden; system_bridge.enabled and system_bridge.port run a System Bridge server on this device; notification_mirrors lists the linked X-Control devices whose notifications this device shows on its own desktop.",
};
