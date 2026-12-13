// How Settings shows X-Control's plain settings rows: each one's label, hint and control, drawn by X-App's SettingRows.

import { shown, type SettingSpec } from "@x-tech-laboratories/x-app/settings";

import { history_days, home_assistant_setting_defaults } from "./settings.ts";

// A text row the browser never fills from what it remembers, such as a broker's address.
function text(key: keyof typeof home_assistant_setting_defaults, label: string, hint: string, placeholder?: string): SettingSpec {
  return { default: home_assistant_setting_defaults[key], ...shown(label, { kind: "text", autocomplete: "off", ...(placeholder ? { placeholder } : {}) }, hint) };
}

// Each row's spec with its default, which an emptied number goes back to.
export const control_shown: Record<string, SettingSpec> = {
  history_days: { default: history_days, ...shown("Keep changes for", { kind: "number", min: 1, unit: "days" }, "Older changes are pruned; each command always keeps its latest.") },
  "home_assistant.enabled": {
    default: home_assistant_setting_defaults["home_assistant.enabled"],
    ...shown("Link to Home Assistant", { kind: "switch" }, "Needs Home Assistant's MQTT integration and a broker, such as the Mosquitto add-on."),
  },
  "home_assistant.broker": text("home_assistant.broker", "Broker", "The broker's address, as mqtt:// or mqtts:// with its port.", "mqtt://homeassistant.local:1883"),
  "home_assistant.username": text("home_assistant.username", "Name", "The name X-Control signs in to the broker with."),
  "home_assistant.password": { default: "", ...shown("Password", { kind: "secret" }, "Kept on this computer and never shown again.") },
  "home_assistant.discovery_prefix": text("home_assistant.discovery_prefix", "Discovery prefix", "The topic Home Assistant reads MQTT discovery from.", "homeassistant"),
  "home_assistant.base_topic": text("home_assistant.base_topic", "Base topic", "The topic readings are published under, followed by this computer's id.", "x-control"),
  "home_assistant.interval": {
    default: home_assistant_setting_defaults["home_assistant.interval"],
    ...shown("Read every", { kind: "number", min: 1, unit: "seconds" }, "How often readings are taken and published."),
  },
};
