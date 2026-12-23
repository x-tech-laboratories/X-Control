// X-Control's page on X-App's base page: the devices, each paired one folding open under Devices, this computer's
// readings and controls, the run commands and their history, the plugins, with X-Control's own settings.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { App } from "@x-tech-laboratories/x-app/app/define";
import type { AppPages, AppSubpage } from "@x-tech-laboratories/x-app/app/web/app_page";
import { HistoryView } from "@x-tech-laboratories/x-app/app/web/item_history";
import type { LocalNotificationsLike } from "@x-tech-laboratories/x-app/phone_notices";

import { app } from "../app.ts";
import { use_data } from "./api.ts";
import { CommandsView } from "./commands/CommandsView.tsx";
import { ComputerView } from "./computer/ComputerView.tsx";
import { DeviceDetail } from "./devices/DeviceView.tsx";
import { DevicesView } from "./devices/DevicesView.tsx";
import { page_plugin_host } from "./plugins.tsx";
import { general_sections } from "./settings/sections.tsx";

// ── Pages ────────────────────────────────────────────────────────────────────

// This device first, then each paired device and each asking to pair, as rows under Devices.
function use_device_rows(): AppSubpage[] {
  const this_device = use_data((api) => api.get_this_device());
  const devices = use_data((api) => api.list_devices());
  const self_row: AppSubpage = { id: "this", label: this_device.data ? `${this_device.data.name} (This Device)` : "This Device" };
  const others = (devices.data ?? []).filter((device) => device.pair_state === "paired" || device.pair_state === "incoming").map((device) => ({ id: device.id, label: device.name }));
  return [self_row, ...others];
}

// Capacitor's plugin proxy answers `.then`, so returning it from an async function hangs Promise resolution.
async function load_phone_notifications(): Promise<LocalNotificationsLike> {
  const { LocalNotifications } = await import("@capacitor/local-notifications");
  return {
    getPending: () => LocalNotifications.getPending(),
    cancel: (options) => LocalNotifications.cancel(options),
    checkPermissions: () => LocalNotifications.checkPermissions(),
    requestPermissions: () => LocalNotifications.requestPermissions(),
    schedule: (options) => LocalNotifications.schedule(options as Parameters<typeof LocalNotifications.schedule>[0]),
    addListener: (event, listener) => LocalNotifications.addListener(event, listener),
    removeDeliveredNotifications: (options) =>
      LocalNotifications.removeDeliveredNotifications(options as Parameters<typeof LocalNotifications.removeDeliveredNotifications>[0]),
  };
}

export const control_pages: AppPages & { app: App } = {
  app,
  pages: [
    {
      id: "devices",
      label: "Devices",
      view: (parts) => (parts[0] === "this" ? <ComputerView /> : parts[0] ? <DeviceDetail id={parts[0]} /> : <DevicesView />),
      use_items: use_device_rows,
    },
    // Older links to #/computer open this device under Devices.
    { id: "computer", label: "This computer", in_sidebar: false, active_as: "devices", view: () => <ComputerView /> },
    { id: "commands", label: "Commands", view: () => <CommandsView /> },
    { id: "history", label: "History", view: () => <HistoryView /> },
  ],
  default_page: "devices",
  general_settings: general_sections,
  // Every plugin on X-App's Plugins page, grouped by kind; each one's panel shows on a device's page.
  get plugins() {
    return { host: page_plugin_host() };
  },
  phone_notifications: load_phone_notifications,
  remote_access_reach: "Phones, browsers and other computers sign in as an admin below and can reach and control your devices through this computer.",
};
