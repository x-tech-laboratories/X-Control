// The page's side of the plugins: X-App's Plugins page lists each one with its on or off and settings, the same records
// the daemon's side reads, so a plugin turned off there stops on the daemon.

// ── Imports ──────────────────────────────────────────────────────────────────

import { page_plugin_storage } from "@x-tech-laboratories/x-app/app/web/page";
import { create_plugin_host, define_plugin, type PluginHost } from "@x-tech-laboratories/x-app/plugins";

import { app_info, bundled_manifests, plugin_kinds } from "../shared/plugins/manifests.ts";

// ── Plugins ──────────────────────────────────────────────────────────────────

const bundled_pages = bundled_manifests.map((manifest) => define_plugin({ ...manifest, start: () => undefined }));

// ── Host ─────────────────────────────────────────────────────────────────────

let current: PluginHost | null = null;

// The host X-App's Plugins page shows, with the bundled plugins added; X-App adds the plugins folder's and starts it.
export function page_plugin_host(): PluginHost {
  if (current) return current;
  const host = create_plugin_host({
    app: app_info,
    kinds: [...plugin_kinds],
    storage: page_plugin_storage(),
    on_error: (plugin_id, error) => console.warn(`plugin ${plugin_id}:`, error),
  });
  for (const plugin of bundled_pages) void host.add(plugin);
  current = host;
  return host;
}

// For tests, which each start from nothing.
export function forget_page_plugins(): void {
  current = null;
}
