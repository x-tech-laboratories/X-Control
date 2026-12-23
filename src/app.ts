// X-Control as the base app runs it: its name, ports and files, the run commands with their history, the paired
// devices' tables, its own settings, the tables its hosts answer themselves (the devices they reach, this computer's
// readings and controls, and its System Bridge server), and its notices.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_app, type AppMethodsOf } from "@x-tech-laboratories/x-app/app/define";
import { item_history_feature } from "@x-tech-laboratories/x-app/app/item_history";
import { read_setting, write_setting } from "@x-tech-laboratories/x-app/settings";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";

import package_json from "../package.json" with { type: "json" };
import { commands_feature } from "./shared/commands/store.ts";
import { computer_api } from "./shared/computer/api.ts";
import { device_api } from "./shared/devices/api.ts";
import { devices_feature } from "./shared/devices/store.ts";
import { item_kinds, wrap_older_versions } from "./shared/history/kinds.ts";
import { link_scheme } from "./shared/links.ts";
import { mcp_instructions } from "./shared/mcp.ts";
import { notice_switches } from "./shared/notices.ts";
import { bundled_manifests, plugin_kinds } from "./shared/plugins/manifests.ts";
import { control_settings, history_days, settings_descriptions } from "./shared/settings.ts";
import { system_bridge_api } from "./shared/system_bridge/api.ts";

// ── History ──────────────────────────────────────────────────────────────────

// An older X-Control kept the days in history.keep_days, and each version as the command's own row; both move to the
// base's way once.
function upgrade_history(database: SqlDatabase): void {
  const kept = read_setting(database, "history.keep_days");
  if (kept !== undefined) {
    if (read_setting(database, "history_days") === undefined) write_setting(database, "history_days", kept);
    database.prepare("DELETE FROM settings WHERE key = 'history.keep_days'").run();
  }
  wrap_older_versions(database);
}

export const history_feature = { ...item_history_feature(item_kinds, { item_id_description: "The run command's id, as list_commands gives it." }), on_open: upgrade_history };

// ── App ──────────────────────────────────────────────────────────────────────

export const app = define_app({
  id: "x-control",
  name: "X-Control",
  env_prefix: "X_CONTROL",
  version: package_json.version,
  summary: "Serves X-Control as a web app, reaches devices over KDE Connect and syncs its daemons.",
  instructions: mcp_instructions,
  data_name: "run commands and settings",
  database_file: "control.db",
  backup_prefix: "control",
  ports: { server: 7780, peer: 23933 },
  server_example: "https://control.example.org",
  features: [commands_feature, devices_feature, history_feature],
  settings: control_settings,
  // Every plugin is shown, added and removed on X-App's Plugins page, grouped by these kinds.
  plugin_kinds,
  plugin_manifests: bundled_manifests,
  synced_theme: true,
  settings_descriptions,
  setting_key_example: "history_days",
  history_days,
  // The token start X-Control's server gave devices before it ran on the base app, so their tokens keep working.
  token_prefix: "xc",
  link_scheme,
  local_mcp: { default_port: 3923 },
  desktop_settings: notice_switches,
  host_tables: {
    // The devices this host reaches over KDE Connect, for anyone signed in, as before.
    devices: { hosts: ["server", "desktop"], api: device_api, network: "any" },
    // This computer's readings and controls, and its link to Home Assistant.
    computer: { hosts: ["server", "desktop"], api: computer_api, network: "any" },
    // This computer's System Bridge server and its keys.
    system_bridge: { hosts: ["server", "desktop"], api: system_bridge_api, network: "any" },
  },
  remote_access: true,
  phone: "portal",
});

// Every call the page can make on the data, as it makes them.
export type ControlStoreMethods = AppMethodsOf<typeof app>;
