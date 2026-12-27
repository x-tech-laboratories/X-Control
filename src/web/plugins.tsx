// The page's side of the plugins: X-App's Plugins page lists each one with its on or off and settings, the same records
// the daemon's side reads, so a plugin turned off there stops on the daemon.

// ── Imports ──────────────────────────────────────────────────────────────────

import { page_plugin_storage } from "@x-tech-laboratories/x-app/app/web/page";
import { create_plugin_host, define_plugin, type PluginHost } from "@x-tech-laboratories/x-app/plugins";

import { feature_commands, state_scopes } from "../shared/device_status/features.ts";
import { app_info, bundled_manifests, plugin_kinds } from "../shared/plugins/manifests.ts";

// ── Plugins ──────────────────────────────────────────────────────────────────

// The plugins X-Control's own devices use, each reporting something or answering a command.
const device_plugins = new Set([...Object.keys(state_scopes), ...Object.values(feature_commands).map((command) => command.plugin)]);

const bundled_pages = bundled_manifests.filter((manifest) => device_plugins.has(manifest.id)).map((manifest) => define_plugin({ ...manifest, start: () => undefined }));

// ── Host ─────────────────────────────────────────────────────────────────────

let current: { host: PluginHost; added: Promise<void> } | null = null;

// The page's host with the bundled plugins added; X-App adds the plugins folder's and starts it before the pages draw.
function page_plugins(): { host: PluginHost; added: Promise<void> } {
  if (current) return current;
  const host = create_plugin_host({
    app: app_info,
    kinds: [...plugin_kinds],
    storage: page_plugin_storage(),
    on_error: (plugin_id, error) => console.warn(`plugin ${plugin_id}:`, error),
  });
  const added = (async () => {
    for (const plugin of bundled_pages) await host.add(plugin);
  })();
  current = { host, added };
  return current;
}

// The host X-App's Plugins page shows.
export function page_plugin_host(): PluginHost {
  return page_plugins().host;
}

// The host once its bundled plugins are in and it has started, which render_app does first in the app itself.
export async function start_page_plugins(): Promise<PluginHost> {
  const { host, added } = page_plugins();
  await added;
  await host.start();
  return host;
}

// For tests, which each start from nothing.
export function forget_page_plugins(): void {
  current = null;
}
