// X-Control's page on X-App's base page: the devices, each with its page under Devices, the run
// commands and their history, the plugins, with X-Control's own settings.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { App } from "@x-tech-laboratories/x-app/app/define";
import type { AppPages, AppSubpage } from "@x-tech-laboratories/x-app/app/web/app_page";
import { HistoryView } from "@x-tech-laboratories/x-app/app/web/item_history";

import { app } from "../app.ts";
import { CommandsView } from "./commands/CommandsView.tsx";
import { DeviceDetail } from "./devices/DeviceView.tsx";
import { DevicesView } from "./devices/DevicesView.tsx";
import { SendPage } from "./devices/SendPage.tsx";
import { use_device_names } from "./devices/known_devices.ts";
import { page_plugin_host } from "./plugins.tsx";
import { general_sections } from "./settings/sections.tsx";

// ── Pages ────────────────────────────────────────────────────────────────────

const own_label = (name: string): string => `${name} (this device)`;

// Each device's page as a row under Devices, this one first.
function use_device_rows(): AppSubpage[] {
  const devices = use_device_names();
  return (devices.data ?? []).map((device) => ({ id: device.id, label: device.is_this_device ? own_label(device.name) : device.name }));
}

export const control_pages: AppPages & { app: App } = {
  app,
  pages: [
    {
      id: "devices",
      label: "Devices",
      view: (parts) => (parts[0] ? <DeviceDetail id={parts[0]} /> : <DevicesView />),
      use_items: use_device_rows,
    },
    // Older links to #/computer open this device under Devices.
    { id: "computer", label: "This computer", in_sidebar: false, active_as: "devices", view: () => <DeviceDetail id="this" /> },
    // Where Android's share sheet leads, the text shared as the rest of the route.
    { id: "send", label: "Send to a device", in_sidebar: false, active_as: "devices", view: (parts) => <SendPage key={parts.join("/")} text={parts.join("/")} /> },
    { id: "commands", label: "Commands", view: () => <CommandsView /> },
    { id: "history", label: "History", view: () => <HistoryView /> },
  ],
  default_page: "devices",
  general_settings: general_sections,
  // Every plugin in Settings' Plugins section, grouped by kind.
  get plugins() {
    return { host: page_plugin_host() };
  },
  remote_access_reach: "Phones, browsers and other computers sign in as an admin below and can reach and control your devices through this computer.",
};
