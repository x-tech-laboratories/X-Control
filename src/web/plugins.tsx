// The page's side of the plugins: each bundled plugin's panel on a device's page, such as its battery or its
// notifications. X-App's Plugins page lists them with their on or off and settings, the same records the daemon's side
// reads, so a plugin turned off there stops on the daemon too.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useEffect, useState, type ComponentType } from "react";
import { create_plugin_host, define_plugin, type PluginHost, type PluginRecords } from "@x-tech-laboratories/x-app/plugins";

import type { DeviceView } from "../shared/devices/model.ts";
import { app_info, bundled_manifests, plugin_kinds, plugins_setting } from "../shared/plugins/manifests.ts";
import { calls } from "./api.ts";
import { panels } from "./devices/panels.tsx";

// ── Api ──────────────────────────────────────────────────────────────────────

export interface DevicePanelProps {
  device: DeviceView;
  // Runs one of the device's actions by its name within the plugin, such as "ring".
  run: (action: string, args?: Record<string, unknown>) => Promise<unknown>;
}

export interface PagePluginApi {
  slots: {
    // What a device's page shows for the plugin, such as its battery.
    device_panel: ComponentType<DevicePanelProps>;
  };
}

// Each bundled plugin's page side fills its panel, if it has one.
const bundled_pages = bundled_manifests.map((manifest) =>
  define_plugin<PagePluginApi>({
    ...manifest,
    start: (context) => {
      const panel = panels[manifest.id];
      if (panel) context.fill_slot("device_panel", panel);
    },
  }),
);

// ── Host ─────────────────────────────────────────────────────────────────────

let current: { host: PluginHost<PagePluginApi>; added: Promise<void> } | null = null;

// The page's host with the bundled plugins added; X-App adds the plugins folder's and starts it before the pages draw.
function page_plugins(): { host: PluginHost<PagePluginApi>; added: Promise<void> } {
  if (current) return current;
  const host = create_plugin_host<PagePluginApi>({
    app: app_info,
    kinds: [...plugin_kinds],
    storage: {
      read: async () => (await calls().get_settings())[plugins_setting] as PluginRecords | undefined,
      write: (records) => calls().set_setting(plugins_setting, records),
    },
    on_error: (plugin_id, error) => console.warn(`plugin ${plugin_id}:`, error),
  });
  const added = (async () => {
    for (const plugin of bundled_pages) await host.add(plugin);
  })();
  current = { host, added };
  return current;
}

// The host X-App's Plugins page shows.
export function page_plugin_host(): PluginHost<PagePluginApi> {
  return page_plugins().host;
}

// The host once its bundled plugins are in and it has started, which render_app does first in the app itself.
export async function start_page_plugins(): Promise<PluginHost<PagePluginApi>> {
  const { host, added } = page_plugins();
  await added;
  await host.start();
  return host;
}

// The started host, or null while it starts.
export function use_page_plugins(): PluginHost<PagePluginApi> | null {
  const [host, set_host] = useState<PluginHost<PagePluginApi> | null>(null);
  useEffect(() => void start_page_plugins().then(set_host), []);
  return host;
}

// For tests, which each start from nothing.
export function forget_page_plugins(): void {
  current = null;
}
