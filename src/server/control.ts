// X-Control's working core, the same in the server, the desktop daemon and the phone's daemon: the plugin host with the
// plugins that device can run, the rows about this device they keep current, the commands they answer, and other
// devices' notifications shown here.

// ── Imports ──────────────────────────────────────────────────────────────────

import type { AskDevice, HostContext, HostServices } from "@x-tech-laboratories/x-app/app/services";
import { this_device } from "@x-tech-laboratories/x-app/permission_store";
import { create_plugin_host, type PluginHost } from "@x-tech-laboratories/x-app/plugins";
import { write_setting } from "@x-tech-laboratories/x-app/settings";
import type { SqlDatabase } from "@x-tech-laboratories/x-app/sql";
import type { DataChange } from "@x-tech-laboratories/x-app/sync_protocol";

import { commands_feature } from "../shared/commands/store.ts";
import type { Notice } from "../shared/notices.ts";
import { app_info, plugin_kinds, plugins_setting } from "../shared/plugins/manifests.ts";
import { app_notice } from "./app_notice.ts";
import { start_device_status, this_device_table, type DeviceStatus } from "./device_status.ts";
import { other_devices } from "./other_devices.ts";
import { start_notice_mirror } from "./notice_mirror.ts";
import { follow_plugin_records, plugin_records } from "./plugin_records.ts";
import type { ControlPlugin, ControlPluginApi } from "./plugins/api.ts";
import type { SystemServices } from "./system/services.ts";

// ── Options ──────────────────────────────────────────────────────────────────

export interface ControlOptions {
  database: () => SqlDatabase;
  system: SystemServices;
  // The plugins this kind of device runs, and those from the plugins folder, which join after them.
  plugins: readonly ControlPlugin[];
  folder_plugins?: readonly ControlPlugin[];
  // Tells the user, where the switch for its kind is on.
  notify: (notice: Notice) => void;
  withdraw: (key: string) => void;
  // A plugin changed; the pages fetch again.
  on_change: () => void;
  // The core wrote synced rows itself, such as this device's status; the pages hear of it and sync sends them.
  wrote?: () => void;
  // This device's sync id from its host; read from the database when the host gives none, as in tests.
  device_id?: () => string;
  // What this device calls itself, and asking another to run a command, where its host has them.
  device_name?: string;
  ask_device?: AskDevice;
  // How often this device's status is read again for its other X-Control devices; once a minute when left out.
  status_every_ms?: number;
  log?: (message: string) => void;
}

export interface Control {
  plugins: PluginHost<ControlPluginApi>;
  // This device's status for its other X-Control devices, and the commands they ask of it.
  device_status: DeviceStatus;
  // Brings what this device does for the others in line with their rows, such as showing their notifications here.
  follow_devices(): Promise<void>;
  // Brings the plugins in line with changed settings and tells other devices of new run commands; null may have changed either.
  after_change(change: DataChange | null): Promise<void>;
  // Replaces the added folder plugins with the current set from the plugins folder.
  reload_folder_plugins(folder_plugins: readonly ControlPlugin[]): Promise<void>;
  stop(): Promise<void>;
}

// ── Control ──────────────────────────────────────────────────────────────────

export async function start_control(options: ControlOptions): Promise<Control> {
  const log = options.log ?? ((message: string) => console.info(message));
  const device_id = options.device_id ?? (() => this_device(options.database()));
  // The device status keeper, once it runs, which plugins tell of changes between the minute's reads.
  let device_status_now: DeviceStatus | null = null;
  const plugins = create_plugin_host<ControlPluginApi>({
    app: app_info,
    kinds: [...plugin_kinds],
    storage: {
      read: () => plugin_records(options.database()),
      write: (records) => write_setting(options.database(), plugins_setting, records),
    },
    services: {
      system: options.system,
      notify: options.notify,
      withdraw: options.withdraw,
      commands: () => commands_feature.methods.list_commands(options.database()),
      log,
      status_changed: (plugin_id) => void device_status_now?.refresh_plugin(plugin_id).catch((error: unknown) => log(`${plugin_id} status: ${String(error)}`)),
      others: other_devices(options.database, device_id),
      ...(options.ask_device ? { ask_device: (device, command, args) => options.ask_device!(device, command, args) } : {}),
    },
    on_error: (plugin_id, error) => log(`plugin ${plugin_id}: ${error instanceof Error ? error.message : String(error)}`),
  });

  for (const plugin of options.plugins) await plugins.add(plugin, "built_in");
  for (const plugin of options.folder_plugins ?? []) await plugins.add(plugin, "added");
  await plugins.start();
  plugins.watch.subscribe(() => options.on_change());
  const device_status = start_device_status({ database: options.database, plugins, device_id, wrote: options.wrote ?? options.on_change, ...(options.device_name ? { device_name: options.device_name } : {}), ...(options.status_every_ms ? { every_ms: options.status_every_ms } : {}), log });
  device_status_now = device_status;
  const notice_mirror = start_notice_mirror({ database: options.database, device_id, notify: options.notify, withdraw: options.withdraw });
  await device_status.refresh();
  await plugins.call("devices.changed");

  // Records changed on another page or device: each plugin is turned on or off and given its settings to match.
  const follow_records = (): Promise<void> => follow_plugin_records(plugins, options.database());

  // Another device's rows or what this one does for it changed.
  const follow_devices = async (): Promise<void> => {
    notice_mirror.follow();
    await plugins.call("devices.changed");
  };

  return {
    plugins,
    device_status,
    follow_devices,
    async after_change(change) {
      const touched = (table: string): boolean => change === null || change.tables.includes(table);
      if (touched("settings")) await follow_records();
      if (touched("device_status") || touched("settings")) await follow_devices();
      if (touched("commands")) await plugins.call("commands.changed");
    },
    async reload_folder_plugins(folder_plugins) {
      for (const status of plugins.list()) {
        if (status.source === "added") await plugins.remove(status.manifest.id);
      }
      const existing = new Set(plugins.list().map((status) => status.manifest.id));
      for (const plugin of folder_plugins) {
        if (!existing.has(plugin.id)) await plugins.add(plugin, "added");
      }
      await follow_records();
      options.on_change();
    },
    async stop() {
      device_status.stop();
      notice_mirror.stop();
      await plugins.stop();
    },
  };
}

// ── Services ─────────────────────────────────────────────────────────────────

export interface ControlHost {
  system: SystemServices;
  plugins: readonly ControlPlugin[];
  // What the others call it in a notice, where the host's name for it says little, as a phone's "localhost".
  name?: string;
  // Reads the plugins folder again, where this host has one.
  load_folder_plugins?: () => Promise<ControlPlugin[]>;
}

// What X-Control runs beside its calls, as X-App's base app starts and stops it on any host.
export async function host_control(context: HostContext, host: ControlHost): Promise<HostServices> {
  const load_folder_plugins = host.load_folder_plugins ?? (async () => []);
  const control = await start_control({
    database: context.database,
    system: host.system,
    plugins: host.plugins,
    folder_plugins: await load_folder_plugins(),
    notify: (notice) => context.notify(app_notice(notice)),
    withdraw: (key) => context.withdraw(key),
    on_change: () => context.announce(),
    wrote: () => context.wrote(),
    device_name: host.name ?? context.device_name,
    ...(context.ask_device ? { ask_device: context.ask_device } : {}),
    ...(context.device_id ? { device_id: context.device_id } : {}),
  });

  // Changes told while it stops come after the database is closed.
  let stopped = false;
  let reload = Promise.resolve();
  return {
    tables: { this_device: this_device_table(control.device_status, () => ({ id: context.device_id?.() ?? "", name: context.device_name }), host.system) },
    // Commands other X-Control devices ask of this one reach its plugins through here.
    own: control.device_status,
    // A first link gives this device its id, so its status is written then rather than at the next minute.
    after_remote_change: () => {
      if (stopped) return;
      void control.device_status.catch_up().catch((error: unknown) => console.warn("device status:", error));
      void control.follow_devices().catch((error: unknown) => console.warn("other devices:", error));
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
          if (!stopped) await control.reload_folder_plugins(await load_folder_plugins());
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
