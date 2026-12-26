// The plugins' on or off and settings as the synced plugins setting keeps them, and bringing a plugin host in line with
// them after the setting changed here or on another device; the same on a computer and on a phone.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { PluginHost, PluginRecords, SettingValues } from "@x-tech-laboratories/x-app/plugins";
import { read_setting } from "@x-tech-laboratories/x-app/settings";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

import { plugins_setting } from "../shared/plugins/manifests.ts";
import type { ControlPluginApi } from "./plugins/api.ts";

// ── Records ──────────────────────────────────────────────────────────────────

export function plugin_records(database: SqlDatabase): PluginRecords {
  const saved = read_setting(database, plugins_setting);
  return saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as PluginRecords) : {};
}

function same_values(first: SettingValues, second: SettingValues): boolean {
  return JSON.stringify(Object.entries(first).sort()) === JSON.stringify(Object.entries(second).sort());
}

// Each plugin is turned on or off and given its settings to match the records.
export async function follow_plugin_records(plugins: PluginHost<ControlPluginApi>, database: SqlDatabase): Promise<void> {
  const records = plugin_records(database);
  for (const status of plugins.list()) {
    const record = records[status.manifest.id];
    const wanted = record?.enabled ?? status.manifest.enabled_by_default ?? true;
    if (!wanted && status.state !== "off") await plugins.disable(status.manifest.id);
    if (wanted && status.state === "off") await plugins.enable(status.manifest.id);
    if (record?.settings && !same_values(record.settings, plugins.settings(status.manifest.id))) await plugins.set_settings(status.manifest.id, { ...plugins.settings(status.manifest.id), ...record.settings });
  }
}
