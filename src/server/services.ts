// What X-Control runs beside its calls on a computer: every bundled plugin and those in the plugins folder, on the web
// server and the desktop daemon.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { HostContext, HostServices } from "@x-tech-laboratories/x-app/app/services";
import { load_plugin_folder } from "@x-tech-laboratories/x-app/plugin_folder";

import { host_control } from "./control.ts";
import type { ControlPlugin, ControlPluginApi } from "./plugins/api.ts";
import { bundled_plugins } from "./plugins/bundled.ts";
import { linux_services } from "./system/linux.ts";
import { sample_computer } from "./system/sample.ts";

// ── Services ─────────────────────────────────────────────────────────────────

export async function control_services(context: HostContext): Promise<HostServices> {
  async function load_folder_plugins(): Promise<ControlPlugin[]> {
    if (!context.plugins_folder) return [];
    const loaded = await load_plugin_folder<ControlPluginApi>(context.plugins_folder, "server");
    for (const problem of loaded.problems) console.warn(`plugin ${problem.name}: ${problem.problem}`);
    return loaded.plugins;
  }
  // "sample" in the server's config keeps a computer in memory, for trying the app out.
  const is_sample = context.kind === "server" && (context.config as { system?: unknown }).system === "sample";
  return host_control(context, { system: is_sample ? sample_computer() : linux_services(), plugins: bundled_plugins, load_folder_plugins });
}
