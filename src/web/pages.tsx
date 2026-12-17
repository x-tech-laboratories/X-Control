// X-Control's page on X-App's base page: the devices, each paired one folding open under Devices, this computer's
// readings and controls, the run commands and their history, the plugins, with X-Control's own settings.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { App } from "@x-tech-laboratories/x-app/app/define";
import type { AppPages, AppSubpage } from "@x-tech-laboratories/x-app/app/web/app_page";
import { HistoryView } from "@x-tech-laboratories/x-app/app/web/item_history";

import { app } from "../app.ts";
import { use_data } from "./api.ts";
import { CommandsView } from "./commands/CommandsView.tsx";
import { ComputerView } from "./computer/ComputerView.tsx";
import { DeviceDetail } from "./devices/DeviceView.tsx";
import { DevicesView } from "./devices/DevicesView.tsx";
import { page_plugin_host } from "./plugins.tsx";
import { general_sections } from "./settings/sections.tsx";

// ── Pages ────────────────────────────────────────────────────────────────────

// Each paired device and each asking to pair, as a row under Devices.
function use_device_rows(): AppSubpage[] {
  const devices = use_data((api) => api.list_devices());
  return (devices.data ?? []).filter((device) => device.pair_state === "paired" || device.pair_state === "incoming").map((device) => ({ id: device.id, label: device.name }));
}

export const control_pages: AppPages & { app: App } = {
  app,
  pages: [
    { id: "devices", label: "Devices", view: (parts) => (parts[0] ? <DeviceDetail id={parts[0]} /> : <DevicesView />), use_items: use_device_rows },
    { id: "computer", label: "This computer", view: () => <ComputerView /> },
    { id: "commands", label: "Commands", view: () => <CommandsView /> },
    { id: "history", label: "History", view: () => <HistoryView /> },
  ],
  default_page: "devices",
  general_settings: general_sections,
  // Every plugin on X-App's Plugins page, grouped by kind; each one's panel shows on a device's page.
  get plugins() {
    return { host: page_plugin_host() };
  },
  phone_notifications: async () => (await import("@capacitor/local-notifications")).LocalNotifications,
  remote_access_reach: "Phones, browsers and other computers sign in as an admin below and can reach and control your devices through this computer.",
};
