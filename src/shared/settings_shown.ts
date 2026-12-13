// How Settings shows X-Control's plain settings rows: each one's label, hint and control, drawn by X-App's SettingRows.

import { shown, type SettingSpec } from "@x-tech-laboratories/x-app/settings";

import { history_days, home_assistant_setting_defaults } from "./settings.ts";

// Each row's spec with its default, which an emptied number goes back to.
export const control_shown: Record<string, SettingSpec> = {
  history_days: { default: history_days, ...shown("Keep changes for", { kind: "number", min: 1, unit: "days" }, "Older changes are pruned; each command always keeps its latest.") },
  "home_assistant.enabled": {
    default: home_assistant_setting_defaults["home_assistant.enabled"],
    ...shown("Link to Home Assistant", { kind: "switch" }, "Needs Home Assistant's MQTT integration and a broker, such as the Mosquitto add-on."),
  },
  "home_assistant.interval": {
    default: home_assistant_setting_defaults["home_assistant.interval"],
    ...shown("Read every", { kind: "number", min: 1, unit: "seconds" }, "How often readings are taken and published."),
  },
};
