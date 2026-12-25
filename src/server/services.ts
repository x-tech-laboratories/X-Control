// What X-Control runs beside its calls, as X-App's base app starts and stops it on the web server and the desktop
// daemon: its KDE Connect identity and the devices it reaches, the plugins, this computer's readings and controls with
// their link to Home Assistant, and its System Bridge server. They answer X-Control's host tables, follow the settings
// and run commands as they change, and tell the user through the base's notices.

// ── Imports ──────────────────────────────────────────────────────────────────

import { homedir } from "node:os";
import { join } from "node:path";

import type { HostContext, HostServices } from "@x-tech-laboratories/x-app/app/services";
import { load_plugin_folder } from "@x-tech-laboratories/x-app/plugin_folder";

import { computer_method_names } from "../shared/computer/api.ts";
import { device_method_names } from "../shared/devices/api.ts";
import { app_link } from "../shared/links.ts";
import type { Notice } from "../shared/notices.ts";
import { system_bridge_method_names } from "../shared/system_bridge/api.ts";
import { read_config } from "./config.ts";
import { default_downloads_folder, start_control, type Control, type ControlOptions } from "./control.ts";
import type { ControlPlugin, ControlPluginApi } from "./plugins/api.ts";
import { linux_services } from "./system/linux.ts";
import { sample_computer } from "./system/sample.ts";

// ── Hosts ────────────────────────────────────────────────────────────────────

// Where each host keeps its identity and files, and how it reaches the network: the server as its config says, the
// desktop beside its database, a dev or test profile off the network's usual ports so it never meets the user's own
// KDE Connect devices.
function host_options(context: HostContext): Pick<ControlOptions, "identity_file" | "downloads_folder" | "mounts_folder" | "system" | "network" | "defaults" | "home_assistant" | "system_bridge"> {
  if (context.kind === "server") {
    const config = read_config(context.config as Parameters<typeof read_config>[0]);
    return {
      identity_file: config.identity_file,
      downloads_folder: config.downloads_folder,
      mounts_folder: config.mounts_folder,
      system: config.system === "sample" ? sample_computer() : linux_services(),
      network: config.network,
      defaults: { ...(config.device_name ? { name: config.device_name } : {}), type: config.device_type },
      home_assistant: config.home_assistant,
      system_bridge: config.system_bridge,
    };
  }
  const is_dev_profile = process.env.X_CONTROL_DEV === "1";
  return {
    identity_file: join(context.profile, "identity.json"),
    downloads_folder: default_downloads_folder(homedir(), context.profile),
    mounts_folder: join(process.env.XDG_RUNTIME_DIR || context.profile, "x-control", "mounts"),
    system: linux_services(),
    network: is_dev_profile ? { discovery: false, tcp_ports: { lowest: 41791, highest: 41799 } } : {},
  };
}

// A notice as the base app shows it, its route a link of X-Control's own.
function app_notice(notice: Notice) {
  return { kind: notice.kind, title: notice.title, body: notice.body, key: notice.key, url: notice.route ? app_link(notice.route) : "", ...(notice.urgency ? { urgency: notice.urgency } : {}) };
}

// The calls of one host table, picked from the control core's by name.
function table_of(control: Control, names: readonly string[]): { methods: object } {
  const methods = control.methods as unknown as Record<string, unknown>;
  return { methods: Object.fromEntries(names.map((name) => [name, methods[name]])) };
}

// ── Services ─────────────────────────────────────────────────────────────────

export async function control_services(context: HostContext): Promise<HostServices> {
  async function load_folder_plugins(): Promise<ControlPlugin[]> {
    if (!context.plugins_folder) return [];
    const loaded = await load_plugin_folder<ControlPluginApi>(context.plugins_folder, "server");
    for (const problem of loaded.problems) console.warn(`plugin ${problem.name}: ${problem.problem}`);
    return loaded.plugins;
  }

  const control = await start_control({
    ...host_options(context),
    database: context.database,
    notify: (notice) => context.notify(app_notice(notice)),
    withdraw: (key) => context.withdraw(key),
    // A device or plugin changed; the pages fetch again.
    on_change: () => context.announce(),
    wrote: () => context.wrote(),
    ...(context.device_id ? { device_id: context.device_id } : {}),
    folder_plugins: await load_folder_plugins(),
  });

  // Changes told while it stops, such as devices going away, come after the database is closed.
  let stopped = false;
  let reload = Promise.resolve();
  return {
    tables: {
      devices: table_of(control, device_method_names),
      computer: table_of(control, computer_method_names),
      system_bridge: table_of(control, system_bridge_method_names),
    },
    // Commands other X-Control devices ask of this one reach its plugins through here.
    own: control.device_status,
    // A first link gives this device its id, so its status is written then rather than at the next minute.
    after_remote_change: () => {
      if (stopped) return;
      void control.device_status.catch_up().catch((error: unknown) => console.warn("device status:", error));
      control.notice_mirror.follow();
    },
    // Settings or run commands changed, here or on another device.
    after_change: (change) => {
      if (!stopped) void control.after_change(change).catch((error: unknown) => console.warn("after a change:", error));
    },
    // An added plugin was unpacked or removed in the plugins folder; reload folder plugins cleanly.
    plugins_changed: () => {
      if (stopped) return;
      reload = reload
        .then(async () => {
          if (stopped) return;
          await control.reload_folder_plugins(await load_folder_plugins());
        })
        .catch((error: unknown) => console.warn("reloading plugins:", error));
    },
    stop: async () => {
      stopped = true;
      await reload;
      return control.stop();
    },
  };
}
